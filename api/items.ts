// POST /api/items { ids: string[], lang } → { names: { [itemId]: title } }
// Titles of the items of the loaded orders, read with OneStock GET /v3/items/{id} (feature "name") and kept in the
// database for 24 hours, so that only the new items are asked to OneStock.
import { ready } from './_lib/db.js';
import { body, handle, HttpError, json, tenantOf } from './_lib/http.js';
import { call } from './_lib/onestock.js';

const MAX_IDS = 2000;
const MAX_CALLS = 400; // OneStock calls per request; the other items are read on the next load
const CONCURRENCY = 8;

/** Title of an item: the "name" feature in the wanted language, else in any language. */
function titleOf(r: any, lang: string): string | undefined {
  const item = r?.item ?? r?.items?.[0] ?? r;
  const f = item?.features;
  if (!f || typeof f !== 'object') return undefined;
  const pick = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const direct = pick(f[lang]?.name) ?? pick(f.name);
  if (typeof direct === 'string' && direct) return direct;
  for (const v of Object.values(f) as any[]) {
    const n = pick(v?.name);
    if (typeof n === 'string' && n) return n;
  }
  return undefined;
}

export const POST = handle(async (req) => {
  const t = tenantOf(req);
  const b = await body<{ ids?: string[]; lang?: string }>(req);
  const lang = (typeof b.lang === 'string' ? b.lang : 'en').slice(0, 5);
  if (!Array.isArray(b.ids) || b.ids.length > MAX_IDS || b.ids.some((id) => typeof id !== 'string' || !id || id.length > 128))
    throw new HttpError(400, `ids must be a list of at most ${MAX_IDS} item IDs`);
  const ids = [...new Set(b.ids)];
  const db = await ready();

  const cached = await db<{ item_id: string; name: string | null }[]>`
    select item_id, name from item_names
    where env = ${t.env} and site_id = ${t.siteId} and lang = ${lang} and item_id = any(${ids})
      and updated_at > now() - interval '24 hours'`;
  const names: Record<string, string> = {};
  const known = new Set<string>();
  for (const r of cached) {
    known.add(r.item_id);
    if (r.name) names[r.item_id] = r.name;
  }

  const queue = ids.filter((id) => !known.has(id)).slice(0, MAX_CALLS);
  const found: { item_id: string; name: string | null }[] = [];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        const r = await call(t, `/items/${encodeURIComponent(id)}`, { features: ['name'], lang });
        const name = titleOf(r, lang) ?? null;
        found.push({ item_id: id, name });
        if (name) names[id] = name;
      } catch {
        // Unknown item or OneStock error: the SKU is shown alone, asked again on the next load.
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  if (found.length)
    await db`
      insert into item_names ${db(found.map((f) => ({ env: t.env, site_id: t.siteId, item_id: f.item_id, lang, name: f.name })), 'env', 'site_id', 'item_id', 'lang', 'name')}
      on conflict (env, site_id, item_id, lang) do update set name = excluded.name, updated_at = now()`;
  return json({ names });
});
