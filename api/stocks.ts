// POST /api/stocks { skus: string[], endpoints: string[] } → { stocks: [{ endpointId, sku, quantity }] }
// Stock levels used by the stock search of the strategies (see _lib/catalog.ts).
import { stocks } from './_lib/catalog.js';
import { body, handle, HttpError, json, tenantOf } from './_lib/http.js';

const ok = (xs: unknown, max: number): xs is string[] =>
  Array.isArray(xs) && xs.length <= max && xs.every((x) => typeof x === 'string' && !!x && x.length <= 128);

export const POST = handle(async (req) => {
  const t = tenantOf(req);
  const b = await body<{ skus?: string[]; endpoints?: string[] }>(req);
  if (!ok(b.skus, 2000) || !ok(b.endpoints, 50)) throw new HttpError(400, 'skus (max 2000) and endpoints (max 50) are expected');
  return json({ stocks: await stocks(t, [...new Set(b.skus)], [...new Set(b.endpoints)]) });
});
