// Stock points of a strategy as an allocation plan: the manual list, or the rules of an OMS orchestration ruleset
// (GET /rulesets) read as steps: stock point filter, sort criteria, maximum number of stock points per order.
// The OneStock specification does not describe the content of a rule's "filter" nor the values of "sort_by":
// the reading below is tolerant and every part it cannot apply is reported, so that the screen can show it.
// Pure code, shared by the browser (simulation) and the server (scheduled runs).
import type { AllocationStep, Endpoint, Ruleset, RulesetRule, StockCriteria } from '../types.js';

export interface Note {
  text: string;
  vars?: Record<string, string | number>;
}

export interface StepReading extends AllocationStep {
  notes: Note[];
}

export interface AllocationPlan {
  steps: StepReading[];
  /** Stock types counted in the available stock. */
  stockTypes: string[];
  uncovered: 'exclude' | 'partial';
  safetyStock?: number;
  /** Problem that prevents the plan from serving any order (no stock point, ruleset not found…). */
  error?: Note;
}

/* ---------- filter of a rule ---------- */

type Doc = Record<string, unknown>;

/** Fields of a stock point that a rule filter can test. */
function docOf(e: Endpoint): Doc {
  return { id: e.id, _id: e.id, endpoint_id: e.id, name: e.name, classification: e.classification ?? {}, ...Object.fromEntries(Object.entries(e.classification ?? {}).map(([k, v]) => [`classification.${k}`, v])) };
}

const get = (d: Doc, path: string): unknown =>
  path in d ? d[path] : path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Doc)[k] : undefined), d);

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const same = (a: unknown, b: unknown) => String(a) === String(b);
const anyIn = (docValue: unknown, wanted: unknown[]) => asList(docValue).some((x) => wanted.some((w) => same(x, w)));

/**
 * OneStock list filter: [["a"], ["b"]] = a OR b; [["a", "b"]] = a AND b (as for the features filters of GET /items).
 * A flat list ["a", "b"] = a OR b.
 */
function listFilter(docValue: unknown, wanted: unknown[]): boolean {
  if (!wanted.length) return true;
  if (wanted.every(Array.isArray)) return (wanted as unknown[][]).some((all) => all.every((w) => anyIn(docValue, [w])));
  return anyIn(docValue, wanted);
}

/** Evaluates a filter on a stock point; unknown operators are reported in `unknown` and ignored. */
function matches(filter: unknown, d: Doc, unknown: Set<string>, path = ''): boolean {
  if (filter === null || filter === undefined) return true;
  if (Array.isArray(filter)) {
    // A list of filter objects: OR between them (e.g. classification: [{ endpoint_type: [["warehouse"]] }]).
    if (filter.every((f) => f && typeof f === 'object' && !Array.isArray(f))) return !filter.length || filter.some((f) => matches(f, d, unknown, path));
    return listFilter(get(d, path), filter);
  }
  if (typeof filter !== 'object') return path ? anyIn(get(d, path), [filter]) : true;
  return Object.entries(filter as Doc).every(([k, v]) => {
    switch (k) {
      case '$and': return asList(v).every((f) => matches(f, d, unknown, path));
      case '$or': return !asList(v).length || asList(v).some((f) => matches(f, d, unknown, path));
      case '$nor': return !asList(v).some((f) => matches(f, d, unknown, path));
      case '$not': return !matches(v, d, unknown, path);
      case '$in': return anyIn(get(d, path), asList(v));
      case '$nin': return !anyIn(get(d, path), asList(v));
      case '$eq': return anyIn(get(d, path), [v]);
      case '$ne': return !anyIn(get(d, path), [v]);
      case '$all': return asList(v).every((w) => anyIn(get(d, path), [w]));
      case '$exists': return (get(d, path) !== undefined) === !!v;
    }
    if (k.startsWith('$')) {
      unknown.add(k);
      return true;
    }
    const key = ['endpoint_ids', 'endpoints', 'ids', 'endpoint_id'].includes(k) && !path ? 'id' : path ? `${path}.${k}` : k;
    const known = key === 'id' || key === 'name' || key.startsWith('classification');
    if (!known && v !== null && typeof v !== 'object') {
      unknown.add(key);
      return true;
    }
    if (!known && Array.isArray(v) && !v.every((x) => x && typeof x === 'object')) {
      unknown.add(key);
      return true;
    }
    return matches(v, d, unknown, key);
  });
}

/** Reads a rule: its stock points (filter applied to the stock points of the site), sort and maximum. */
export function readRule(rule: RulesetRule, endpoints: Endpoint[], index: number): StepReading {
  const notes: Note[] = [];
  const unknown = new Set<string>();
  const hasFilter = rule.filter !== undefined && rule.filter !== null && !(typeof rule.filter === 'object' && !Array.isArray(rule.filter) && !Object.keys(rule.filter as object).length);
  const eps = endpoints.filter((e) => matches(rule.filter, docOf(e), unknown)).map((e) => e.id);
  if (unknown.size) notes.push({ text: 'Filter parts not applied: {parts}.', vars: { parts: [...unknown].join(', ') } });
  if (!hasFilter) notes.push({ text: 'No stock point filter: every stock point of the site.' });

  let sort: 'priority' | 'stock' = 'priority';
  const unsorted: string[] = [];
  for (const c of rule.sort_criteria ?? []) {
    const by = (c.sort_by ?? '').toLowerCase();
    if (/stock|quantit|availab/.test(by)) sort = 'stock';
    else if (by) unsorted.push(c.sort_by!);
  }
  if (unsorted.length) notes.push({ text: 'Sort criteria not simulated: {criteria} (stock points kept in the order of the list).', vars: { criteria: unsorted.join(', ') } });

  const maxSplits = typeof rule.max === 'number' && rule.max > 0 ? rule.max : undefined;
  return { name: rule.name || `#${index + 1}`, endpoints: eps, sort, maxSplits, notes };
}

/** Stock criteria saved by an earlier version ({ mode: single | multiple, … }) read as manual stock points. */
export function normalizeStock(sc: StockCriteria): StockCriteria {
  const old = sc as StockCriteria & { mode?: 'single' | 'multiple' };
  if (old.source) return sc;
  return {
    source: 'manual',
    endpoints: old.mode === 'single' ? (old.endpoints ?? []).slice(0, 1) : old.endpoints ?? [],
    sort: 'priority',
    rule: old.mode === 'single' ? 'complete' : old.rule ?? 'complete',
    maxSplits: old.maxSplits,
    uncovered: old.uncovered ?? 'exclude',
    safetyStock: old.safetyStock,
  };
}

/** Allocation plan of the stock criteria of a strategy. */
export function buildPlan(stock: StockCriteria, endpoints: Endpoint[], rulesets: Ruleset[]): AllocationPlan {
  const sc = normalizeStock(stock);
  const base = { uncovered: sc.uncovered, safetyStock: sc.safetyStock, stockTypes: sc.stockTypes?.length ? sc.stockTypes : [DEFAULT_STOCK_TYPE] };
  if (sc.source === 'ruleset') {
    const rs = rulesets.find((r) => r.id === sc.rulesetId);
    if (!rs) return { ...base, steps: [], error: { text: 'Orchestration ruleset "{name}" not found in the OMS.', vars: { name: sc.rulesetName ?? sc.rulesetId ?? '' } } };
    const steps = rs.rules.map((r, i) => readRule(r, endpoints, i));
    if (!steps.some((s) => s.endpoints.length)) return { ...base, steps, error: { text: 'No stock point matches the rules of this ruleset.' } };
    return { ...base, steps };
  }
  if (!sc.endpoints.length) return { ...base, steps: [], error: { text: 'Choose at least one stock point: without it, no order can be served.' } };
  return {
    ...base,
    steps: [{ name: 'manual', endpoints: sc.endpoints, sort: sc.sort ?? 'priority', maxSplits: sc.rule === 'complete' ? 1 : sc.maxSplits, notes: [] }],
  };
}

/** Stock type counted when none is chosen: the stock on hand. */
export const DEFAULT_STOCK_TYPE = 'on_hand';
/** Stock types of OneStock offered even before any stock is read. */
export const KNOWN_STOCK_TYPES = ['on_hand', 'in_transit'];

/** Stock points whose stock must be read for a plan. */
export const planEndpoints = (p: AllocationPlan) => [...new Set(p.steps.flatMap((s) => s.endpoints))];
