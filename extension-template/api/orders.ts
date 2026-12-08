// GET /api/orders → order lines in the line statuses of the settings (see _lib/orders.ts), with the item titles.
// Example route: copy it and adapt the fields of _lib/orders.ts to your extension.
import { itemNames } from './_lib/onestock-api.js';
import { handle, json, tenantOf } from './_lib/http.js';
import { fetchOrderLines } from './_lib/orders.js';

export const GET = handle(async (req) => {
  const t = tenantOf(req);
  const lang = (new URL(req.url).searchParams.get('lang') || 'en').slice(0, 5);
  const r = await fetchOrderLines(t);
  const names = await itemNames(t, [...new Set(r.lines.map((l) => l.sku))].slice(0, 2000), lang).catch(() => ({}));
  return json({ ...r, itemNames: names });
});
