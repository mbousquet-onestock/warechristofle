// Simulation of a wave before it is validated: the stock point of each line of the selected orders, in priority
// order, following the allocation plan of the strategy (manual stock points or OMS ruleset). Without stock
// criteria, the stock point already set on the line in OneStock is kept.
// Pure code, shared by the browser (simulation screen) and the server (scheduled runs).
import type { OrderLine, OrderSummary, Selection, StockData } from '../types.js';
import { Allocator, Coverage } from './allocation.js';
import type { AllocationPlan } from './rulesets.js';

export interface SimulatedOrder {
  id: string;
  priority: number;
  order: OrderSummary;
  coverage: Coverage;
  /** Step (manual list or rule of the ruleset) that served the order. */
  step?: string;
  lines: { line: OrderLine; endpointId: string | null; kept: boolean; available?: number | null }[];
}

export interface Simulation {
  orders: SimulatedOrder[];
  /** Per stock point: orders, lines, units sent. */
  byEndpoint: { endpointId: string; orders: number; lines: number; units: number }[];
  sent: { orders: number; lines: number; units: number };
  /** Orders left out (no line can be served). */
  excluded: number;
  partial: number;
}

export function simulate(selection: Selection, byId: Map<string, OrderSummary>, plan: AllocationPlan | null, stocks: StockData): Simulation {
  const allocator = plan ? new Allocator(plan, stocks) : null;
  const orders: SimulatedOrder[] = [];
  selection.orderIds.forEach((id) => {
    const o = byId.get(id);
    if (!o) return;
    const keep = new Set(selection.lineIds[id] ?? o.lines.map((l) => l.id));
    const lines = o.lines.filter((l) => keep.has(l.id));
    if (!allocator) {
      orders.push({ id, priority: orders.length + 1, order: o, coverage: 'full', lines: lines.map((line) => ({ line, endpointId: line.endpointId ?? null, kept: true })) });
      return;
    }
    const a = allocator.propose(lines, id);
    allocator.commit(a, id);
    const kept = new Set(a.kept.map((l) => l.id));
    orders.push({
      id, priority: orders.length + 1, order: o, coverage: a.coverage, step: a.step,
      lines: lines.map((line) => ({ line, endpointId: a.endpoints[line.id], kept: kept.has(line.id), available: a.available[line.id] })),
    });
  });
  const by = new Map<string, { orders: Set<string>; lines: number; units: number }>();
  const sent = { orders: 0, lines: 0, units: 0 };
  for (const o of orders) {
    const kept = o.lines.filter((l) => l.kept);
    if (kept.length) sent.orders++;
    for (const l of kept) {
      sent.lines++;
      sent.units += l.line.quantity;
      const ep = l.endpointId ?? '';
      const e = by.get(ep) ?? { orders: new Set<string>(), lines: 0, units: 0 };
      e.orders.add(o.id);
      e.lines++;
      e.units += l.line.quantity;
      by.set(ep, e);
    }
  }
  return {
    orders,
    byEndpoint: [...by].map(([endpointId, e]) => ({ endpointId, orders: e.orders.size, lines: e.lines, units: e.units })),
    sent,
    excluded: orders.filter((o) => !o.lines.some((l) => l.kept)).length,
    partial: orders.filter((o) => o.lines.some((l) => l.kept) && o.lines.some((l) => !l.kept)).length,
  };
}

/** Lines of a simulation to send in a wave, in priority order, with their stock point. */
export function waveOrdersOf(sim: Simulation, itemNames: Record<string, string> = {}) {
  return sim.orders
    .map((o) => ({
      orderId: o.id,
      lines: o.lines.filter((l) => l.kept).map((l) => ({
        id: l.line.id, sku: l.line.sku, quantity: l.line.quantity, status: l.line.status,
        ...(itemNames[l.line.sku] ? { name: itemNames[l.line.sku] } : {}),
        ...(l.endpointId ? { endpointId: l.endpointId } : {}),
        ...(l.line.endpointId ? { previousEndpointId: l.line.endpointId } : {}),
      })),
    }))
    .filter((o) => o.lines.length)
    .map((o, i) => ({ ...o, priority: i + 1 }));
}
