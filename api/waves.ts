// Waves launched from a strategy (manual validation or schedule) or a manual orchestration.
// GET    /api/waves                     → { waves: Wave[] } (newest first)
// POST   /api/waves                     → launches a wave { strategyId?, strategyName, manual?, orders: [{ orderId, priority, lines }] }
//   (see _lib/launch.ts: saves the wave and moves its lines to the status after launch, in priority order)
// DELETE /api/waves?before=YYYY-MM-DD or ?all=1 → purge (settings key required)
import { ready } from './_lib/db.js';
import { body, handle, HttpError, json, requireAdmin, tenantOf } from './_lib/http.js';
import { launchWave, Wave } from './_lib/launch.js';

export const GET = handle(async (req) => {
  const t = tenantOf(req);
  const db = await ready();
  const rows = await db<{ data: Wave }[]>`
    select data from waves where env = ${t.env} and site_id = ${t.siteId} order by created_at desc, id desc limit 200`;
  return json({ waves: rows.map((r) => r.data) });
});

export const POST = handle(async (req) => {
  const t = tenantOf(req);
  const b = await body<Wave>(req);
  return json(await launchWave(t, { ...b, scheduled: false }));
});

export const DELETE = handle(async (req) => {
  requireAdmin(req);
  const t = tenantOf(req);
  const sp = new URL(req.url).searchParams;
  const before = sp.get('before');
  const all = sp.get('all') === '1';
  if (!all && !(before && /^\d{4}-\d{2}-\d{2}$/.test(before))) throw new HttpError(400, 'Give before=YYYY-MM-DD or all=1');
  const db = await ready();
  const r = all
    ? await db`delete from waves where env = ${t.env} and site_id = ${t.siteId}`
    : await db`delete from waves where env = ${t.env} and site_id = ${t.siteId} and created_at < ${before + 'T00:00:00Z'}::timestamptz`;
  return json({ ok: true, deleted: r.count });
});
