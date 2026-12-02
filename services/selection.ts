// Wave selection: groups the loaded order lines by order, keeps the orders that meet the criteria of a
// strategy (order conditions, OR groups, line conditions), sorts them by priority and applies the wave limits.
import { Allocator } from './allocation.js';
import type {
  Dataset, InfoCondition, InfoSource, InfoValue, LineConditions, OrderConditions, OrderDateFilter, OrderLine, OrderSummary,
  Range, Selection, SortRule, StockLevel, WaveCriteria,
} from '../types.js';

const DAY = 86_400_000;

/** Time (ms) of an order date: Unix timestamp in seconds or milliseconds, or an ISO / YYYY-MM-DD string. */
export function orderTime(date: number | string | null | undefined): number | undefined {
  if (date === null || date === undefined || date === '') return undefined;
  if (typeof date === 'number') return date < 1e12 ? date * 1000 : date;
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`).getTime() : Date.parse(date);
  return isNaN(ms) ? undefined : ms;
}

/** [start, end) in ms of an order date condition, in the browser's time zone. */
export function orderDateRange(f: OrderDateFilter, now = new Date()): [number, number] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (f.mode === 'relative') {
    const a = Math.max(f.fromDays, f.toDays);
    const b = Math.min(f.fromDays, f.toDays);
    return [today - a * DAY, today - b * DAY + DAY];
  }
  const start = f.from ? new Date(`${f.from}T00:00:00`).getTime() : -Infinity;
  const end = f.to ? new Date(`${f.to}T00:00:00`).getTime() + DAY : Infinity;
  return [start, end];
}

export function infoMatches(c: InfoCondition, value: InfoValue | undefined): boolean {
  if (c.operator === 'exists') return value !== undefined && value !== '';
  if (c.operator === 'not_exists') return value === undefined || value === '';
  if (value === undefined) return c.operator === 'not_in' || c.operator === 'neq';
  if (c.type === 'number') {
    const v = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    const xs = c.values.map((x) => Number(x.replace(',', '.'))).filter((x) => !isNaN(x));
    if (isNaN(v) || !xs.length) return false;
    switch (c.operator) {
      case 'eq': case 'in': return xs.includes(v);
      case 'neq': case 'not_in': return !xs.includes(v);
      case 'gt': return v > xs[0];
      case 'gte': return v >= xs[0];
      case 'lt': return v < xs[0];
      case 'lte': return v <= xs[0];
      default: return false;
    }
  }
  if (c.type === 'boolean') {
    const v = typeof value === 'boolean' ? value : ['true', '1', 'yes', 'oui'].includes(String(value).toLowerCase());
    const want = ['true', '1', 'yes', 'oui'].includes((c.values[0] ?? 'true').toLowerCase());
    return c.operator === 'neq' ? v !== want : v === want;
  }
  const v = String(value).toLowerCase();
  const xs = c.values.map((x) => x.trim().toLowerCase()).filter(Boolean);
  switch (c.operator) {
    case 'in': case 'eq': return xs.includes(v);
    case 'not_in': case 'neq': return !xs.includes(v);
    case 'contains': return xs.some((x) => v.includes(x));
    default: return false;
  }
}

/** Information keys and values found in the loaded lines, per source (for the condition editors). */
export function infoCatalog(lines: OrderLine[]): Record<InfoSource, Map<string, Set<string>>> {
  const cat = { order: new Map(), customer: new Map(), item: new Map(), destination: new Map(), carrier: new Map() } as Record<InfoSource, Map<string, Set<string>>>;
  for (const l of lines)
    for (const [source, fields] of Object.entries(l.info ?? {}) as [InfoSource, Record<string, InfoValue>][])
      for (const [k, v] of Object.entries(fields ?? {})) {
        const set = cat[source].get(k) ?? new Set<string>();
        if (set.size < 200) set.add(String(v));
        cat[source].set(k, set);
      }
  return cat;
}

/** Groups the lines by order (in the order they were loaded). */
export function groupOrders(lines: OrderLine[]): OrderSummary[] {
  const map = new Map<string, OrderSummary>();
  for (const l of lines) {
    let o = map.get(l.orderId);
    if (!o) {
      o = { id: l.orderId, date: l.date, channel: l.channel, orderTypes: l.orderTypes ?? [], customer: l.customer, country: l.country, carrier: l.carrier, promisedDate: l.promisedDate, lines: [], units: 0 };
      map.set(l.orderId, o);
    }
    o.lines.push(l);
    o.units += l.quantity;
  }
  return [...map.values()];
}

const terms = (q?: string) => (q ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const inRange = (v: number, r?: Range) => !r || ((r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max));

/** Test of a line against the line conditions. */
function lineMatcher(c: LineConditions, itemNames: Record<string, string>): (l: OrderLine) => boolean {
  const itemTerms = terms(c.itemQuery);
  return (l) => {
    if (itemTerms.length && !itemTerms.some((q) => l.sku.toLowerCase().includes(q) || (itemNames[l.sku] ?? '').toLowerCase().includes(q))) return false;
    if (c.endpoints && !c.endpoints.includes(l.endpointId ?? '')) return false;
    if (!inRange(l.quantity, c.quantity)) return false;
    if (c.infoConditions?.some((x) => x.field.trim() && !infoMatches(x, l.info?.[x.source]?.[x.field.trim()]))) return false;
    return true;
  };
}

/** Test of an order (with its candidate lines) against one group of order conditions. */
function orderMatcher(g: OrderConditions): (o: OrderSummary, lines: OrderLine[]) => boolean {
  const range = g.orderDate ? orderDateRange(g.orderDate) : undefined;
  const customerTerms = terms(g.customerQuery);
  const orderTerms = terms(g.orderQuery);
  return (o, lines) => {
    if (g.statuses?.length && !lines.some((l) => g.statuses!.includes(l.status))) return false;
    if (g.salesChannels && !g.salesChannels.includes(o.channel ?? '')) return false;
    if (g.orderTypes && !o.orderTypes.some((x) => g.orderTypes!.includes(x))) return false;
    if (g.countries && !g.countries.includes(o.country ?? '')) return false;
    if (g.carriers && !g.carriers.includes(o.carrier ?? '')) return false;
    if (orderTerms.length && !orderTerms.some((q) => o.id.toLowerCase().includes(q))) return false;
    if (customerTerms.length && !customerTerms.some((q) => (o.customer ?? '').toLowerCase().includes(q))) return false;
    if (!inRange(o.lines.length, g.lineCount)) return false;
    if (!inRange(o.units, g.unitCount)) return false;
    // Order-level information fields are the same on every line of the order; the first line is read.
    if (g.infoConditions?.some((c) => c.field.trim() && !infoMatches(c, o.lines[0]?.info?.[c.source]?.[c.field.trim()]))) return false;
    if (range) {
      // Orders without a date are left out when a date condition is set.
      const ms = orderTime(o.date);
      if (ms === undefined || ms < range[0] || ms >= range[1]) return false;
    }
    return true;
  };
}

/** Lines of an order that enter the wave, or null when the order does not meet the criteria. */
export function candidateLines(criteria: WaveCriteria, itemNames: Record<string, string> = {}) {
  const lineOk = lineMatcher(criteria.line, itemNames);
  const groups = [criteria.order, ...(criteria.orGroups ?? [])].map(orderMatcher);
  return (o: OrderSummary): OrderLine[] | null => {
    const kept = o.lines.filter(lineOk);
    if (!kept.length || (criteria.completeOrdersOnly && kept.length < o.lines.length)) return null;
    // Status condition: only the lines in the wanted statuses of the matching group are kept.
    for (const [i, matches] of groups.entries()) {
      const g = i === 0 ? criteria.order : criteria.orGroups![i - 1];
      const lines = g.statuses?.length ? kept.filter((l) => g.statuses!.includes(l.status)) : kept;
      if (lines.length && matches(o, lines)) return lines;
    }
    return null;
  };
}

/** Value of an order for a sort rule. */
function sortValue(o: OrderSummary, r: SortRule): string | number | undefined {
  switch (r.field) {
    case 'date': return orderTime(o.date);
    case 'promisedDate': return orderTime(o.promisedDate);
    case 'lineCount': return o.lines.length;
    case 'unitCount': return o.units;
    case 'channel': return o.channel;
    case 'orderType': return o.orderTypes[0];
    case 'country': return o.country;
    case 'carrier': return o.carrier;
    case 'info': {
      const v = r.infoSource && r.infoField ? o.lines[0]?.info?.[r.infoSource]?.[r.infoField] : undefined;
      return typeof v === 'boolean' ? (v ? 1 : 0) : v;
    }
  }
}

/** Comparison of two orders by the sort rules; missing values come last. */
export function comparator(rules: SortRule[]): (a: OrderSummary, b: OrderSummary) => number {
  return (a, b) => {
    for (const r of rules) {
      if (r.values?.length && ['channel', 'orderType', 'country', 'carrier'].includes(r.field)) {
        const rank = (o: OrderSummary) => {
          const vs = r.field === 'orderType' ? o.orderTypes : [String(sortValue(o, r) ?? '')];
          const i = Math.min(...vs.map((v) => r.values!.indexOf(v)).map((i) => (i < 0 ? Infinity : i)));
          return i;
        };
        const d = rank(a) - rank(b);
        if (d) return d;
        continue;
      }
      const va = sortValue(a, r);
      const vb = sortValue(b, r);
      if (va === vb) continue;
      if (va === undefined || va === '') return 1;
      if (vb === undefined || vb === '') return -1;
      const d = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true });
      if (d) return r.direction === 'desc' ? -d : d;
    }
    return 0;
  };
}

export interface SelectionResult {
  selection: Selection;
  /** Orders meeting the criteria, before the stock search and the wave limits. */
  matched: number;
  /** Orders left out because the stock search could not serve them. */
  uncovered: number;
  /** Orders left out by the maximum number of orders or units. */
  overLimit: number;
  /** Stock point of each line of the wave (stock search only). */
  endpoints: Record<string, string | null>;
}

/**
 * Orders of a wave for criteria: matching orders, sorted by priority, served by the stock search (when set)
 * in priority order, within the wave limits.
 */
export function buildSelection(
  orders: OrderSummary[],
  criteria: WaveCriteria,
  ctx: { itemNames?: Record<string, string>; stocks?: StockLevel[] } = {},
): SelectionResult {
  const pick = candidateLines(criteria, ctx.itemNames);
  const matched: { o: OrderSummary; lines: OrderLine[] }[] = [];
  for (const o of orders) {
    const lines = pick(o);
    if (lines) matched.push({ o, lines });
  }
  const cmp = comparator(criteria.sort);
  matched.sort((x, y) => cmp(x.o, y.o));
  const allocator = criteria.stock ? new Allocator(criteria.stock, ctx.stocks ?? []) : null;
  const orderIds: string[] = [];
  const lineIds: Record<string, string[]> = {};
  const endpoints: Record<string, string | null> = {};
  let units = 0;
  let uncovered = 0;
  let overLimit = 0;
  for (const m of matched) {
    if (criteria.maxOrders && orderIds.length >= criteria.maxOrders) {
      overLimit++;
      continue;
    }
    const a = allocator?.propose(m.lines);
    const lines = a ? a.kept : m.lines;
    if (!lines.length) {
      uncovered++;
      continue;
    }
    const u = lines.reduce((n, l) => n + l.quantity, 0);
    if (criteria.maxUnits && units + u > criteria.maxUnits) {
      overLimit++;
      continue;
    }
    if (a) {
      allocator!.commit(a);
      Object.assign(endpoints, a.endpoints);
    }
    units += u;
    orderIds.push(m.o.id);
    lineIds[m.o.id] = lines.map((l) => l.id);
  }
  return { selection: { orderIds, lineIds }, matched: matched.length, uncovered, overLimit, endpoints };
}

/** Totals of a selection. */
export function selectionTotals(sel: Selection, byId: Map<string, OrderSummary>) {
  let lines = 0;
  let units = 0;
  for (const id of sel.orderIds) {
    const o = byId.get(id);
    if (!o) continue;
    const keep = new Set(sel.lineIds[id] ?? o.lines.map((l) => l.id));
    for (const l of o.lines) if (keep.has(l.id)) { lines++; units += l.quantity; }
  }
  return { orders: sel.orderIds.length, lines, units };
}

/** Distinct values of the loaded data, for the condition pickers. */
export function options(data: Dataset) {
  const uniq = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
  const known = data.salesChannels ?? [];
  const extraChannels = uniq(data.lines.map((l) => l.channel)).filter((id) => !known.some((c) => c.id === id)).map((id) => ({ id, name: id }));
  return {
    statuses: data.statusOptions.length ? data.statusOptions : uniq(data.lines.map((l) => l.status)),
    channels: [...known, ...extraChannels],
    orderTypes: uniq(data.lines.flatMap((l) => l.orderTypes ?? [])),
    countries: uniq(data.lines.map((l) => l.country)),
    carriers: uniq(data.lines.map((l) => l.carrier)),
    /** Stock points of the site, plus stock points found on the lines. */
    endpoints: [
      ...(data.endpoints ?? []),
      ...uniq(data.lines.map((l) => l.endpointId)).filter((id) => !(data.endpoints ?? []).some((e) => e.id === id)).map((id) => ({ id, name: id })),
    ],
    info: infoCatalog(data.lines),
  };
}
export type Options = ReturnType<typeof options>;

export const emptyCriteria = (statuses: string[] = []): WaveCriteria => ({
  order: statuses.length ? { statuses: [...statuses] } : {},
  line: {},
  completeOrdersOnly: false,
  sort: [{ id: 'date', field: 'date', direction: 'asc' }],
});
