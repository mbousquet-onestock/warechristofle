// Stock search: chooses the stock point of each line of the wave, order by order in priority order, following an
// allocation plan (steps tried in turn: the manual stock points, or the rules of an OMS ruleset).
// Each order served consumes the stock, so the orders with the highest priority are served first.
// Pure code, shared by the browser (simulation) and the server (scheduled runs).
import type { OrderLine, StockLevel } from '../types.js';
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
}

const key = (endpointId: string, sku: string) => `${endpointId}\u0000${sku}`;

export class Allocator {
  private avail = new Map<string, number>();

  constructor(private plan: AllocationPlan, stocks: StockLevel[]) {
    const wanted = new Set(planEndpoints(plan));
    for (const s of stocks) {
      if (!wanted.has(s.endpointId)) continue;
      const k = key(s.endpointId, s.sku);
      this.avail.set(k, (this.avail.get(k) ?? 0) + Math.max(0, s.quantity));
    }
    const safety = Math.max(0, plan.safetyStock ?? 0);
    if (safety) for (const [k, v] of this.avail) this.avail.set(k, Math.max(0, v - safety));
  }

  private left = (ep: string, sku: string, used: Map<string, number>) => (this.avail.get(key(ep, sku)) ?? 0) - (used.get(key(ep, sku)) ?? 0);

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
  propose(lines: OrderLine[]): OrderAllocation {
    const empty: Record<string, string | null> = Object.fromEntries(lines.map((l) => [l.id, null]));
    if (this.plan.error) return { coverage: 'none', endpoints: empty, kept: [] };
    let best: { endpoints: Record<string, string | null>; served: OrderLine[]; step: string } | undefined;
    for (const step of this.plan.steps) {
      if (!step.endpoints.length) continue;
      const endpoints = this.tryStep(step, lines);
      const served = lines.filter((l) => endpoints[l.id]);
      if (served.length === lines.length) return { coverage: 'full', endpoints, kept: lines, step: step.name };
      if (served.length > (best?.served.length ?? 0)) best = { endpoints, served, step: step.name };
    }
    if (!best) return { coverage: 'none', endpoints: empty, kept: [] };
    if (this.plan.uncovered === 'exclude') return { coverage: 'partial', endpoints: best.endpoints, kept: [] };
    return { coverage: 'partial', endpoints: best.endpoints, kept: best.served, step: best.step };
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
