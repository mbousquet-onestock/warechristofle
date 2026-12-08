// Order lines (line item groups) whose state is one of the configured line statuses.
// One row per line item group: order id, date, item, quantity, state, sales channel, order types,
// customer, stock point, destination country, and the free "information" fields of the order, customer,
// order item, destination and carrier. The front-end groups the lines by order to build the waves.
import { getConfig } from './db.js';
import { HttpError, Tenant } from './http.js';
import { call } from './onestock.js';

const PAGE = 50; // OneStock maximum for GET /orders
const MAX_PAGES = 40;

const BASE_FIELDS = ['id', 'date', 'sales_channel', 'types', 'line_item_groups.id', 'line_item_groups.item_id', 'line_item_groups.quantity', 'line_item_groups.state'];
const INFO_FIELDS = [
  'information',
  'customer',
  'order_items._id',
  'order_items.information',
  'line_item_groups.order_item_id',
  'delivery.destination.information',
  'delivery_promise.original_delivery_option.delivery_routes',
];
/** Optional fields (allowed by GET /orders), asked for first; dropped when OneStock refuses them. */
const EXTRA_FIELDS = ['line_item_groups.endpoint_id', 'delivery.destination.address', 'reservation_rank'];
/** Delivery date announced to the customer: delivery option sent to the customer, and current ETAs. */
const PROMISE_FIELDS = ['sent_delivery_option', 'current_delivery_etas'];
const CUSTOMER_FIELDS = ['customer.first_name', 'customer.last_name', 'customer.email'];
/** Field sets tried in turn when OneStock answers 400/422 to the previous one. */
const TIERS = [
  [...BASE_FIELDS, ...INFO_FIELDS, ...EXTRA_FIELDS, ...PROMISE_FIELDS],
  [...BASE_FIELDS, ...INFO_FIELDS, ...EXTRA_FIELDS],
  [...BASE_FIELDS, ...INFO_FIELDS],
  [...BASE_FIELDS, ...CUSTOMER_FIELDS],
];

type Value = string | number | boolean;
type Info = Record<string, Value>;

/** Keeps the scalar values of an information map; objects and arrays become JSON text. */
function flat(o: unknown): Info | undefined {
  if (!o || typeof o !== 'object') return undefined;
  const out: Info = {};
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    out[k] = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : JSON.stringify(v);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Carrier of the order's first delivery route: name, option and its information fields. */
function carrierInfo(o: any): Info | undefined {
  const c = o?.delivery_promise?.original_delivery_option?.delivery_routes?.[0]?.carrier ?? o?.delivery?.carrier;
  if (!c) return undefined;
  return { ...(c.name ? { name: String(c.name) } : {}), ...(c.option ? { option: String(c.option) } : {}), ...(flat(c.information) ?? {}) };
}

export type OrderLineRow = {
  id: string; orderId: string; date: number | string | null; sku: string; quantity: number; status: string;
  channel?: string; orderTypes?: string[]; customer?: string; endpointId?: string; country?: string; carrier?: string;
  /** Reservation rank of the order (sorted alphabetically: the smallest rank has the highest priority). */
  reservationRank?: string;
  /** Delivery date announced to the customer: Unix timestamp or ISO date. */
  promisedDate?: number | string;
  info?: Record<string, Info | undefined>;
};

/**
 * Delivery date announced to the customer: latest date of the delivery option sent to the customer
 * (sent_delivery_option.eta_end), else its earliest date, else the current ETA, else the original promise.
 */
function promisedDate(o: any): number | string | undefined {
  const sent = o?.sent_delivery_option;
  const cur = o?.current_delivery_etas;
  const orig = o?.delivery_promise?.original_delivery_option;
  for (const v of [sent?.eta_end, sent?.eta_start, cur?.eta_end, orig?.eta_end, orig?.eta_start])
    if ((typeof v === 'number' && v > 0) || (typeof v === 'string' && v)) return v;
  return undefined;
}

/** Country of the destination address: address.regions.country (code or name), else address.country. */
function countryOf(o: any): string | undefined {
  const a = o?.delivery?.destination?.address;
  const c = a?.regions?.country ?? a?.country;
  if (typeof c === 'string' && c) return c;
  if (c && typeof c === 'object') return str(c.code) ?? str(c.name);
  return undefined;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined);

/** Order lines of the site in the line statuses of the settings (lineStatuses), or in the statuses given. */
export async function fetchOrderLines(t: Tenant, only?: string[]) {
  const cfg = await getConfig(t);
  const statuses = only?.length ? only : cfg?.settings?.lineStatuses ?? [];
  if (!statuses.length) throw new HttpError(409, 'No order line status is configured for this site');

  let tier = 0;
  const lines: OrderLineRow[] = [];
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = () =>
      call(t, '/orders', { fields: TIERS[tier], filter: { line_item_group: { state: { from: statuses } } }, pagination: { limit: PAGE, start: page * PAGE } });
    let r: any;
    for (;;) {
      try {
        r = await query();
        break;
      } catch (e) {
        if (tier >= TIERS.length - 1 || !(e instanceof HttpError) || !/\((400|422)\)/.test(e.message)) throw e;
        tier++;
      }
    }
    const orders = (r?.orders ?? []) as any[];
    for (const o of orders) {
      const c = o.customer ?? {};
      const name = [c.first_name, c.last_name].filter(Boolean).join(' ');
      const customer = [name, c.email ? `<${c.email}>` : ''].filter(Boolean).join(' ') || undefined;
      const itemInfo = new Map<string, Info | undefined>(((o.order_items ?? []) as any[]).map((i) => [String(i._id ?? i.id), flat(i.information)]));
      const carrier = carrierInfo(o);
      const orderInfo = {
        order: flat(o.information),
        customer: flat(c.information),
        destination: flat(o.delivery?.destination?.information),
        carrier,
      };
      for (const g of o.line_item_groups ?? []) {
        if (!statuses.includes(g.state)) continue;
        const info = { ...orderInfo, item: g.order_item_id ? itemInfo.get(String(g.order_item_id)) : undefined };
        lines.push({
          id: String(g.id),
          orderId: String(o.id),
          date: typeof o.date === 'number' || typeof o.date === 'string' ? o.date : null,
          sku: String(g.item_id),
          quantity: Number(g.quantity) || 0,
          status: String(g.state),
          channel: o.sales_channel,
          orderTypes: Array.isArray(o.types) ? o.types.map(String) : undefined,
          customer,
          endpointId: str(g.endpoint_id),
          country: countryOf(o),
          reservationRank: str(o.reservation_rank),
          carrier: carrier?.name ? String(carrier.name) : undefined,
          promisedDate: promisedDate(o),
          ...(Object.values(info).some(Boolean) ? { info } : {}),
        });
      }
    }
    if (orders.length < PAGE) break;
    if (page === MAX_PAGES - 1) truncated = true;
  }
  return { lines, statuses, truncated, infoAvailable: tier < TIERS.length - 1 };
}
