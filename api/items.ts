// POST /api/items { ids: string[], lang } → { names: { [itemId]: title } }
// Titles of the items of the loaded orders: GET item (feature "name"), cached 24 hours (see _lib/catalog.ts).
import { itemNames } from './_lib/catalog.js';
import { body, handle, HttpError, json, tenantOf } from './_lib/http.js';

const MAX_IDS = 2000;

export const POST = handle(async (req) => {
  const t = tenantOf(req);
  const b = await body<{ ids?: string[]; lang?: string }>(req);
  const lang = (typeof b.lang === 'string' ? b.lang : 'en').slice(0, 5);
  if (!Array.isArray(b.ids) || b.ids.length > MAX_IDS || b.ids.some((id) => typeof id !== 'string' || !id || id.length > 128))
    throw new HttpError(400, `ids must be a list of at most ${MAX_IDS} item IDs`);
  return json({ names: await itemNames(t, [...new Set(b.ids)], lang) });
});
