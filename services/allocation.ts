// Stock search: chooses the stock point of each line of the wave, order by order in priority order.
// Each order served consumes the stock, so the orders with the highest priority are served first.
// Pure code, shared by the browser (simulation) and the server (scheduled runs).
import type { OrderLine, StockCriteria, StockLevel } from '../types.js';

export type Coverage = 'full' | 'partial' | 'none';

export interface OrderAllocation {
  coverage: Coverage;
  /** Line ID → stock point; lines without stock point cannot be served. */
  endpoints: Record<string, string | null>;
  /** Lines that enter the wave: all lines when fully served, the served lines when partial orders are kept, none otherwise. */
  kept: OrderLine[];
}

const key = (endpointId: string, sku: string) => `${endpointId}\u0000${sku}`;

export class Allocator {
  private avail = new Map<string, number>();
  private eps: string[];

  constructor(private sc: StockCriteria, stocks: StockLevel[]) {
    this.eps = sc.mode === 'single' ? sc.endpoints.slice(0, 1) : sc.endpoints;
    const safety = Math.max(0, sc.safetyStock ?? 0);
    const wanted = new Set(this.eps);
    for (const s of stocks) {
      if (!wanted.has(s.endpointId)) continue;
      const k = key(s.endpointId, s.sku);
      this.avail.set(k, (this.avail.get(k) ?? 0) + Math.max(0, s.quantity));
    }
    if (safety) for (const [k, v] of this.avail) this.avail.set(k, Math.max(0, v - safety));
  }

  private has = (ep: string, l: OrderLine, used = new Map<string, number>()) =>
    (this.avail.get(key(ep, l.sku)) ?? 0) - (used.get(key(ep, l.sku)) ?? 0) >= l.quantity;

  /** Proposed allocation of an order with the stock left; nothing is consumed. */
  propose(lines: OrderLine[]): OrderAllocation {
    const endpoints: Record<string, string | null> = Object.fromEntries(lines.map((l) => [l.id, null]));
    if (!this.eps.length) return { coverage: 'none', endpoints, kept: [] };

    // First stock point (by priority) that has every line of the order: no split when it can be avoided.
    const fits = (ep: string) => {
      const used = new Map<string, number>();
      return lines.every((l) => {
        if (!this.has(ep, l, used)) return false;
        used.set(key(ep, l.sku), (used.get(key(ep, l.sku)) ?? 0) + l.quantity);
        return true;
      });
    };
    const whole = this.eps.find(fits);
    if (whole) {
      lines.forEach((l) => (endpoints[l.id] = whole));
      return { coverage: 'full', endpoints, kept: lines };
    }

    if (this.sc.mode === 'single' || this.sc.rule === 'complete') {
      if (this.sc.uncovered === 'exclude') return { coverage: 'none', endpoints, kept: [] };
      // Partial orders kept: the stock point that serves the most lines, by priority on a tie.
      let best: { ep: string; served: OrderLine[] } | undefined;
      for (const e of this.eps) {
        const u = new Map<string, number>();
        const served = lines.filter((l) => {
          if (!this.has(e, l, u)) return false;
          u.set(key(e, l.sku), (u.get(key(e, l.sku)) ?? 0) + l.quantity);
          return true;
        });
        if (served.length > (best?.served.length ?? 0)) best = { ep: e, served };
      }
      if (!best) return { coverage: 'none', endpoints, kept: [] };
      best.served.forEach((l) => (endpoints[l.id] = best!.ep));
      return { coverage: 'partial', endpoints, kept: best.served };
    }

    // Split (no stock point has the whole order): each line from the first stock point (by priority) that has it,
    // within the maximum of stock points per order.
    const used = new Map<string, number>();
    const chosen: string[] = [];
    const max = this.sc.maxSplits && this.sc.maxSplits > 0 ? this.sc.maxSplits : Infinity;
    for (const l of lines) {
      const candidates = chosen.length >= max ? chosen : this.eps;
      const ep = candidates.find((e) => this.has(e, l, used));
      if (!ep) continue;
      endpoints[l.id] = ep;
      used.set(key(ep, l.sku), (used.get(key(ep, l.sku)) ?? 0) + l.quantity);
      if (!chosen.includes(ep)) chosen.push(ep);
    }
    const served = lines.filter((l) => endpoints[l.id]);
    if (served.length === lines.length) return { coverage: 'full', endpoints, kept: lines };
    if (!served.length || this.sc.uncovered === 'exclude') return { coverage: served.length ? 'partial' : 'none', endpoints, kept: [] };
    return { coverage: 'partial', endpoints, kept: served };
  }

  /** Consumes the stock of the lines kept. */
  commit(a: OrderAllocation) {
    for (const l of a.kept) {
      const ep = a.endpoints[l.id];
      if (!ep) continue;
      const k = key(ep, l.sku);
      this.avail.set(k, (this.avail.get(k) ?? 0) - l.quantity);
    }
  }
}

/** Stock points whose stock must be read for criteria. */
export const stockEndpoints = (sc?: StockCriteria) => (!sc ? [] : sc.mode === 'single' ? sc.endpoints.slice(0, 1) : sc.endpoints);
