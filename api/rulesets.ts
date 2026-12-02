// GET /api/rulesets → { rulesets: [{ id, name, rules }] }: orchestration rulesets of the OMS (OneStock GET /v3/rulesets),
// offered as the way to choose the stock points of a strategy.
import { rulesets } from './_lib/catalog.js';
import { handle, json, tenantOf } from './_lib/http.js';

export const GET = handle(async (req) => json({ rulesets: await rulesets(tenantOf(req)) }));
