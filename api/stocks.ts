// POST /api/stocks { skus: string[], endpoints: string[] } → { stocks, reservations, reservationsError? }
// Stock on hand (GET /stocks) and stock location reservations (GET /reserved_stocks) used by the simulation:
// available stock = stock on hand − reservations (see _lib/catalog.ts).
import { reservations, stocks } from './_lib/catalog.js';
import { body, handle, HttpError, json, tenantOf } from './_lib/http.js';

const ok = (xs: unknown, max: number): xs is string[] =>
  Array.isArray(xs) && xs.length <= max && xs.every((x) => typeof x === 'string' && !!x && x.length <= 128);

export const POST = handle(async (req) => {
  const t = tenantOf(req);
  const b = await body<{ skus?: string[]; endpoints?: string[] }>(req);
  if (!ok(b.skus, 2000) || !ok(b.endpoints, 50)) throw new HttpError(400, 'skus (max 2000) and endpoints (max 50) are expected');
  const skus = [...new Set(b.skus)];
  const eps = [...new Set(b.endpoints)];
  const [levels, reserved] = await Promise.all([
    stocks(t, skus, eps),
    reservations(t, skus, eps).then((r) => ({ list: r }), (e: Error) => ({ list: [], error: e.message })),
  ]);
  return json({ stocks: levels, reservations: reserved.list, ...('error' in reserved ? { reservationsError: reserved.error } : {}) });
});
