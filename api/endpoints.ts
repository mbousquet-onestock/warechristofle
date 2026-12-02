// GET /api/endpoints → { endpoints: [{ id, name, types }] }: stock points of the site (OneStock GET /v3/endpoints),
// limited to the stock point type (endpoint_type classification) set in the settings, if any.
import { endpoints } from './_lib/catalog.js';
import { getConfig } from './_lib/db.js';
import { handle, json, tenantOf } from './_lib/http.js';

export const GET = handle(async (req) => {
  const t = tenantOf(req);
  const cfg = await getConfig(t);
  return json({ endpoints: await endpoints(t, cfg?.stock_point_type) });
});
