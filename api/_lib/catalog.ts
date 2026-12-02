// Catalogue data read from OneStock: item titles, stock points (endpoints) and stock levels.
// The OneStock calls of this file are the ones to check first if the API answers differently:
//   - item titles:  GET /v3/items with features ["name"] (as in the Flaschenpost template), then GET /v3/items/{id}
//                   for the items the list did not return;
//   - stock points: GET /v3/endpoints, fields _id + name (as in the Flaschenpost template);
//   - stocks:       GET /v3/stocks filtered on items and stock points.
import { ready } from './db.js';
import { HttpError, Tenant } from './http.js';
import { call } from './onestock.js';

const pick = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/** Title of an item: the "name" feature in the wanted language, else in any language, else a "name" field. */
function titleOf(item: any, lang: string): string | undefined {
  if (!item || typeof item !== 'object') return undefined;
  const f = item.features;
  if (f && typeof f === 'object') {
    const direct = pick(f[lang]?.name) ?? pick(f.name);
    if (typeof direct === 'string' && direct) return direct;
    for (const v of Object.values(f) as any[]) {
      const n = pick(v?.name);
      if (typeof n === 'string' && n) return n;
    }
  }
  const n = pick(item.name);
  return typeof n === 'string' && n ? n : undefined;
}

const ITEM_BATCH = 50;
const MAX_SINGLE_CALLS = 300;
const CONCURRENCY = 8;

async function pool<T>(items: T[], fn: (x: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x);
  }));
}

/** Titles of items (GET item, feature "name"), cached 24 hours in the database. */
export async function itemNames(t: Tenant, ids: string[], lang: string): Promise<Record<string, string>> {
  const db = await ready();
  const names: Record<string, string> = {};
  const cached = await db<{ item_id: string; name: string }[]>`
    select item_id, name from item_names
    where env = ${t.env} and site_id = ${t.siteId} and lang = ${lang} and item_id = any(${ids}) and name is not null
      and updated_at > now() - interval '24 hours'`;
  cached.forEach((r) => (names[r.item_id] = r.name));
  const missing = ids.filter((id) => !names[id]);
  const found: Record<string, string> = {};

  // 1. GET /items by batches of IDs, feature "name".
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += ITEM_BATCH) batches.push(missing.slice(i, i + ITEM_BATCH));
  await pool(batches, async (batch) => {
    try {
      const r = await call(t, '/items', { features: ['name'], lang, filter: { id: { in: batch } }, pagination: { limit: batch.length, start: 0 } });
      for (const item of (r?.items ?? []) as any[]) {
        const id = String(item?.id ?? item?._id ?? '');
        const name = titleOf(item, lang);
        if (id && name && batch.includes(id)) found[id] = name;
      }
    } catch {
      /* filter refused: the items are read one by one below */
    }
  });

  // 2. GET /items/{id} for the items still without a title.
  const single = missing.filter((id) => !found[id]).slice(0, MAX_SINGLE_CALLS);
  await pool(single, async (id) => {
    try {
      const r = await call(t, `/items/${encodeURIComponent(id)}`, { features: ['name'], lang });
      const name = titleOf(r?.item ?? r, lang);
      if (name) found[id] = name;
    } catch {
      /* unknown item: the code is shown alone */
    }
  });

  const rows = Object.entries(found).map(([item_id, name]) => ({ env: t.env, site_id: t.siteId, item_id, lang, name }));
  if (rows.length)
    await db`
      insert into item_names ${db(rows, 'env', 'site_id', 'item_id', 'lang', 'name')}
      on conflict (env, site_id, item_id, lang) do update set name = excluded.name, updated_at = now()`;
  return { ...names, ...found };
}

const PAGE = 100;

/** Stock points of the site. */
export async function endpoints(t: Tenant): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  for (let start = 0; start < 5000; start += PAGE) {
    const r = await call(t, '/endpoints', { fields: ['_id', 'name'], pagination: { limit: PAGE, start } });
    const page = (r?.endpoints ?? []) as { id?: string; _id?: string; name?: string }[];
    for (const e of page) {
      const id = String(e.id ?? e._id ?? '');
      if (id) out.push({ id, name: e.name || id });
    }
    if (page.length < PAGE) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Available quantity of a stock row, whatever its shape (number, or object with available / quantity). */
function quantityOf(s: any): number {
  const q = s?.available ?? s?.quantity ?? s?.stock ?? s?.value;
  if (typeof q === 'number') return q;
  if (q && typeof q === 'object') {
    const v = q.available ?? q.value ?? q.quantity ?? q.stock;
    if (typeof v === 'number') return v;
  }
  return Number(q) || 0;
}

/** Stock levels of items at stock points. */
export async function stocks(t: Tenant, skus: string[], eps: string[]): Promise<{ endpointId: string; sku: string; quantity: number }[]> {
  if (!skus.length || !eps.length) return [];
  const out: { endpointId: string; sku: string; quantity: number }[] = [];
  const batches: string[][] = [];
  for (let i = 0; i < skus.length; i += ITEM_BATCH) batches.push(skus.slice(i, i + ITEM_BATCH));
  let error: Error | undefined;
  await pool(batches, async (batch) => {
    for (let start = 0; start < 10_000; start += PAGE) {
      let r: any;
      try {
        r = await call(t, '/stocks', { filter: { item_id: { in: batch }, endpoint_id: { in: eps } }, pagination: { limit: PAGE, start } });
      } catch (e) {
        error ||= e as Error;
        return;
      }
      const page = (r?.stocks ?? r?.stock ?? []) as any[];
      for (const s of page) {
        const sku = String(s.item_id ?? s.item?.id ?? '');
        const endpointId = String(s.endpoint_id ?? s.endpoint?.id ?? '');
        if (sku && endpointId && eps.includes(endpointId)) out.push({ endpointId, sku, quantity: quantityOf(s) });
      }
      if (page.length < PAGE) break;
    }
  });
  if (error && !out.length) throw new HttpError(502, `Stocks unavailable: ${error.message}`);
  return out;
}
