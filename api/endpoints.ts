// GET /api/endpoints → { endpoints: [{ id, name }] }: stock points of the site (OneStock GET /v3/endpoints).
import { endpoints } from './_lib/catalog.js';
import { handle, json, tenantOf } from './_lib/http.js';

export const GET = handle(async (req) => json({ endpoints: await endpoints(tenantOf(req)) }));
