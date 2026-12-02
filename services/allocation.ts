// Stock search: chooses the stock point of each line of the wave, order by order in priority order, following an
// allocation plan (steps tried in turn: the manual stock points, or the rules of an OMS ruleset).
// Each order served consumes the stock, so the orders with the highest priority are served first.
// Pure code, shared by the browser (simulation) and the server (scheduled runs).
import type { OrderLine, StockData } from '../types.js';
import type { AllocationPlan, StepReading } from './rulesets.js';
import { planEndpoints } from './rulesets.js';

export type Coverage = 'full' | 'partial' | 'none';

export interface OrderAllocation {
  coverage: Coverage;
  /** Line ID → stock point; lines without stock point cannot be served. */
  endpoints: Record<string, string | null>;
  /** Lines that enter the wave: all lines when fully served, the served lines when partial orders are kept, none otherwise. */
  kept: OrderLine[];
  /** Step (manual list or rule of the ruleset) that served the order. */
  step?: string;
  /** Line ID → stock available for the order at the stock point considered for the line (chosen one, else first tried). */
  available: Record<string, number | null>;
}

const key = (endpointId: string, sku: string) => `${endpointId}\u0000${sku}`;

/**
 * Available stock = quantity on hand − all the reservations at the stock point − safety stock. The reservations of an
 * order are given back to that order: they already hold its stock, so they are not counted twice.
 */
export class Allocator {
  private avail = new Map<string, number>();
  /** Order ID → stock it holds (reservations), per stock point and item. */
  private own = new Map<string, Map<string, number>>();
  /** Order being allocated (its reservations are added to the stock available). */
  private current = new Map<string, number>();

  constructor(private plan: AllocationPlan, stock: StockData) {
    const wanted = new Set(planEndpoints(plan));
    const types = new Set(plan.stockTypes);
    for (const s of stock.levels) {
      if (!wanted.has(s.endpointId) || !types.has(s.type ?? 'on_hand')) continue;
      const k = key(s.endpointId, s.sku);
      this.avail.set(k, (this.avail.get(k) ?? 0) + Math.max(0, s.quantity));
    }
    const safety = Math.max(0, plan.safetyStock ?? 0);
    if (safety) for (const [k, v] of this.avail) this.avail.set(k, Math.max(0, v - safety));
    for (const r of stock.reservations) {
      if (!wanted.has(r.endpointId) || r.quantity <= 0 || !types.has(r.stockType ?? 'on_hand')) continue;
      const k = key(r.endpointId, r.sku);
      this.avail.set(k, (this.avail.get(k) ?? 0) - r.quantity);
      const o = this.own.get(r.orderId) ?? new Map<string, number>();
      o.set(k, (o.get(k) ?? 0) + r.quantity);
      this.own.set(r.orderId, o);
    }
  }

  private left = (ep: string, sku: string, used: Map<string, number>) =>
    (this.avail.get(key(ep, sku)) ?? 0) + (this.current.get(key(ep, sku)) ?? 0) - (used.get(key(ep, sku)) ?? 0);

  /** Stock points of a step in the order they are tried for these lines. */
  private ordered(step: StepReading, lines: OrderLine[]): string[] {
    if (step.sort !== 'stock') return step.endpoints;
    const none = new Map<string, number>();
    const score = (ep: string) => {
      let served = 0;
      let units = 0;
      for (const l of lines) {
        const q = this.left(ep, l.sku, none);
        if (q >= l.quantity) served++;
        units += Math.max(0, q);
      }
      return served * 1e9 + units;
    };
    return [...step.endpoints].sort((a, b) => score(b) - score(a));
  }

  /** Lines served by a step: one stock point for the whole order when possible, else split within the maximum. */
  private tryStep(step: StepReading, lines: OrderLine[]): Record<string, string | null> {
    const eps = this.ordered(step, lines);
    const endpoints: Record<string, string | null> = Object.fromEntries(lines.map((l) => [l.id, null]));
    const take = (ep: string, l: OrderLine, used: Map<string, number>) => {
      if (this.left(ep, l.sku, used) < l.quantity) return false;
      used.set(key(ep, l.sku), (used.get(key(ep, l.sku)) ?? 0) + l.quantity);
      return true;
    };
    // 1. A single stock point that has every line.
    for (const ep of eps) {
      const used = new Map<string, number>();
      if (lines.every((l) => take(ep, l, used))) {
        lines.forEach((l) => (endpoints[l.id] = ep));
        return endpoints;
      }
    }
    // 2. Split: each line from the first stock point that has it, within the maximum of stock points.
    const max = step.maxSplits && step.maxSplits > 0 ? step.maxSplits : Infinity;
    if (max > 1) {
      const used = new Map<string, number>();
      const chosen: string[] = [];
      for (const l of lines) {
        const ep = (chosen.length >= max ? chosen : eps).find((e) => take(e, l, used));
        if (!ep) continue;
        endpoints[l.id] = ep;
        if (!chosen.includes(ep)) chosen.push(ep);
      }
      return endpoints;
    }
    // 3. Complete orders only: the stock point that serves the most lines (used when partial orders are kept).
    let best: Record<string, string | null> = endpoints;
    let bestCount = 0;
    for (const ep of eps) {
      const used = new Map<string, number>();
      const served = lines.filter((l) => take(ep, l, used));
      if (served.length > bestCount) {
        bestCount = served.length;
        best = { ...endpoints, ...Object.fromEntries(served.map((l) => [l.id, ep])) };
      }
    }
    return best;
  }

  /** Proposed allocation of an order with the stock left; nothing is consumed. */
  propose(lines: OrderLine[], orderId = lines[0]?.orderId ?? ''): OrderAllocation {
    this.current = this.own.get(orderId) ?? new Map();
    const a = this.allocate(lines);
    // Stock available for the order, at the chosen stock point (else the first one tried), before this order.
    const none = new Map<string, number>();
    const first = this.plan.steps.find((s) => s.endpoints.length)?.endpoints[0];
    for (const l of lines) {
      const ep = a.endpoints[l.id] ?? first;
      a.available[l.id] = ep ? Math.max(0, this.left(ep, l.sku, none)) : null;
    }
    return a;
  }

  private allocate(lines: OrderLine[]): OrderAllocation {
    const empty: Record<string, string | null> = Object.fromEntries(lines.map((l) => [l.id, null]));
    const available: Record<string, number | null> = {};
    if (this.plan.error) return { coverage: 'none', endpoints: empty, kept: [], available };
    let best: { endpoints: Record<string, string | null>; served: OrderLine[]; step: string } | undefined;
    for (const step of this.plan.steps) {
      if (!step.endpoints.length) continue;
      const endpoints = this.tryStep(step, lines);
      const served = lines.filter((l) => endpoints[l.id]);
      if (served.length === lines.length) return { coverage: 'full', endpoints, kept: lines, step: step.name, available };
      if (served.length > (best?.served.length ?? 0)) best = { endpoints, served, step: step.name };
    }
    if (!best) return { coverage: 'none', endpoints: empty, kept: [], available };
    if (this.plan.uncovered === 'exclude') return { coverage: 'partial', endpoints: best.endpoints, kept: [], available };
    return { coverage: 'partial', endpoints: best.endpoints, kept: best.served, step: best.step, available };
  }

  /** Consumes the stock of the lines kept (the reservations of the order already hold part of it). */
  commit(a: OrderAllocation, orderId = a.kept[0]?.orderId ?? '') {
    const own = this.own.get(orderId);
    for (const l of a.kept) {
      const ep = a.endpoints[l.id];
      if (!ep) continue;
      const k = key(ep, l.sku);
      const held = Math.min(l.quantity, own?.get(k) ?? 0);
      if (own && held) own.set(k, (own.get(k) ?? 0) - held);
      this.avail.set(k, (this.avail.get(k) ?? 0) - (l.quantity - held));
    }
    this.current = new Map();
  }
}
