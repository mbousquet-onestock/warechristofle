// GET /api/orders → order lines (line item groups) whose state is one of the configured line statuses (see _lib/orders.ts).
import { handle, json, tenantOf } from './_lib/http.js';
import { fetchOrderLines } from './_lib/orders.js';

export const GET = handle(async (req) => json(await fetchOrderLines(tenantOf(req))));
