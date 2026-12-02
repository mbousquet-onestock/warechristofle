// Launch of a wave: saves it and, when a status after launch is set in the settings, moves each OneStock order line
// (line item group) of the wave to that status, highest priority first: PATCH /line_item_groups/{id} { from, to }.
// Used by POST /api/waves (manual validation) and by the scheduled runs (api/cron.ts).
import { getConfig, ready } from './db.js';
import { HttpError, Tenant } from './http.js';
import { call } from './onestock.js';

export type WaveLine = { id: string; sku: string; name?: string; quantity: number; status: string; endpointId?: string };
export type WaveOrder = { orderId: string; priority: number; lines: WaveLine[] };
export type Wave = {
  id?: string;
  createdAt?: string;
  strategyId?: string | null;
  strategyName: string;
  manual?: boolean;
  scheduled?: boolean;
  orders: WaveOrder[];
  statusUpdate?: { target: string; updated: number; failed: { lineId: string; orderId: string; error: string }[] } | null;
};

const MAX_LINES = 1000; // order lines updated per launch (one OneStock call each)
const CONCURRENCY = 6;

export function validateWave(b: Wave) {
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
}

export async function launchWave(t: Tenant, b: Wave) {
  validateWave(b);
  const sorted = [...b.orders].sort((a, c) => a.priority - c.priority);
  const cfg = await getConfig(t);
  const target = cfg?.launch_status || '';
  const allLines = sorted.flatMap((o) => o.lines.map((l) => ({ ...l, orderId: o.orderId })));
  if (target && allLines.length > MAX_LINES) throw new HttpError(400, `Too many order lines to update at once (${allLines.length}, max ${MAX_LINES})`);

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
    scheduled: !!b.scheduled,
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
  return { wave, target, updated: target ? allLines.length - failed.size : 0, failed: failed.size };
}
