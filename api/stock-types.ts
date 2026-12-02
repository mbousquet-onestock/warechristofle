// GET /api/stock-types → { stockTypes: [{ id, name }] }: stock types of the site, from OneStock GET /v3/configurations
// (key "stock"), offered in the stock types of a strategy.
import { stockTypes } from './_lib/catalog.js';
import { handle, json, tenantOf } from './_lib/http.js';

export const GET = handle(async (req) => json({ stockTypes: await stockTypes(tenantOf(req)) }));
