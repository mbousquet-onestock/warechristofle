// Waves launched from a strategy or a manual orchestration.
// GET    /api/waves                     → { waves: Wave[] } (newest first)
// POST   /api/waves                     → launches a wave { strategyId?, strategyName, orders: [{ orderId, priority, lines }] }
//   Saves the wave and, when a status after launch is set in the settings, moves each OneStock order line
//   (line item group) of the wave to that status, order by order in priority order:
//   PATCH /line_item_groups/{id} { line_item_group: { from, to } }.
// DELETE /api/waves?before=YYYY-MM-DD or ?all=1 → purge (settings key required)
import { getConfig, ready } from './_lib/db.js';
import { body, handle, HttpError, json, requireAdmin, tenantOf } from './_lib/http.js';
import { call } from './_lib/onestock.js';

type WaveLine = { id: string; sku: string; name?: string; quantity: number; status: string };
type WaveOrder = { orderId: string; priority: number; lines: WaveLine[] };
type Wave = {
  id?: string;
  createdAt?: string;
  strategyId?: string | null;
  strategyName: string;
  manual?: boolean;
  orders: WaveOrder[];
  statusUpdate?: { target: string; updated: number; failed: { lineId: string; orderId: string; error: string }[] } | null;
};

const MAX_LINES = 1000; // order lines updated per launch (one OneStock call each)
const CONCURRENCY = 6;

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
  const orders = Array.isArray(b.orders) ? b.orders : [];
  if (!orders.length || orders.length > 2000) throw new HttpError(400, 'Between 1 and 2000 orders are expected');
  if (typeof b.strategyName !== 'string' || b.strategyName.length > 200) throw new HttpError(400, 'Invalid strategy name');
  if (b.strategyId != null && (typeof b.strategyId !== 'string' || !/^[\w-]{1,64}$/.test(b.strategyId))) throw new HttpError(400, 'Invalid strategy id');
  orders.forEach((o, i) => {
    if (typeof o.orderId !== 'string' || !Number.isFinite(o.priority) || !Array.isArray(o.lines) || !o.lines.length)
      throw new HttpError(400, `Order ${i + 1}: order ID, priority and lines are required`);
    o.lines.forEach((l) => {
      if (typeof l.id !== 'string' || typeof l.status !== 'string') throw new HttpError(400, `Order ${o.orderId}: invalid line`);
    });
  });
  if (JSON.stringify(orders).length > 2_000_000) throw new HttpError(400, 'Request too large');

  const sorted = [...orders].sort((a, b) => a.priority - b.priority);
  const cfg = await getConfig(t);
  const target = cfg?.launch_status || '';
  const allLines = sorted.flatMap((o) => o.lines.map((l) => ({ ...l, orderId: o.orderId })));
  if (target && allLines.length > MAX_LINES) throw new HttpError(400, `Too many order lines to update at once (${allLines.length}, max ${MAX_LINES})`);

  // Move the order lines to the status after launch, highest priority first.
  const failed = new Map<string, string>();
  if (target) {
    const queue = allLines.filter((l) => l.status !== target);
    const worker = async () => {
      for (let l = queue.shift(); l; l = queue.shift()) {
        try {
          await call(t, `/line_item_groups/${encodeURIComponent(l.id)}`, { line_item_group: { from: l.status, to: target } }, 'PATCH');
        } catch (e) {
          failed.set(l.id, (e as Error).message.slice(0, 300));
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  const stamp = new Date();
  const wave: Wave = {
    id: `WAVE-${stamp.toISOString().slice(0, 10).replace(/-/g, '')}-${stamp.getTime().toString(36).slice(-5).toUpperCase()}`,
    createdAt: stamp.toISOString(),
    strategyId: b.strategyId ?? null,
    strategyName: b.strategyName,
    manual: !!b.manual,
    orders: sorted,
    statusUpdate: target
      ? {
          target,
          updated: allLines.filter((l) => !failed.has(l.id)).length,
          failed: allLines.filter((l) => failed.has(l.id)).map((l) => ({ lineId: l.id, orderId: l.orderId, error: failed.get(l.id)! })),
        }
      : null,
  };
  const db = await ready();
  await db`insert into waves (env, site_id, id, data) values (${t.env}, ${t.siteId}, ${wave.id!}, ${db.json(wave as never)})`;
  return json({ wave, target, updated: target ? allLines.length - failed.size : 0, failed: failed.size });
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
