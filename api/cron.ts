// GET /api/cron → scheduled runs of the strategies, called every 15 minutes by the GitHub Actions workflow
// .github/workflows/scheduled-waves.yml (or by Vercel Cron on a Pro plan).
// For each site in dynamic mode with a OneStock connection, each strategy whose schedule has a time in the last
// 20 minutes is run once: orders loaded, selection and stock search as on the screens, then the wave is launched
// without review. Each run is recorded in schedule_runs so that a time is never run twice.
// The caller sends "Authorization: Bearer <CRON_SECRET>"; the route refuses any other call.
import { ready } from './_lib/db.js';
import { handle, HttpError, json, Tenant } from './_lib/http.js';
import { fetchOrderLines } from './_lib/orders.js';
import { endpoints, itemNames, reservations, rulesets, stocks } from './_lib/catalog.js';
import { getConfig } from './_lib/db.js';
import { launchWave } from './_lib/launch.js';
import { buildSelection, groupOrders } from '../services/selection.js';
import { buildPlan, planEndpoints } from '../services/rulesets.js';
import { simulate, waveOrdersOf } from '../services/simulation.js';
import { slotsBetween } from '../services/schedule.js';
import type { Strategy } from '../types.js';

const WINDOW_MS = 20 * 60_000;

/** Same steps as on the screens: selection, simulation with the stock points of the strategy, launch. */
async function runStrategy(t: Tenant, s: Strategy) {
  const { lines } = await fetchOrderLines(t);
  const orders = groupOrders(lines);
  const skus = [...new Set(lines.map((l) => l.sku))].slice(0, 2000);
  const names = s.criteria.line.itemQuery ? await itemNames(t, skus, 'en').catch(() => ({})) : {};
  const sel = buildSelection(orders, s.criteria, { itemNames: names });
  if (!sel.selection.orderIds.length) return { orders: 0 };

  let plan = null;
  if (s.criteria.stock) {
    const cfg = await getConfig(t);
    const [eps, rs] = await Promise.all([endpoints(t, cfg?.stock_point_type), s.criteria.stock.source === 'ruleset' ? rulesets(t) : Promise.resolve([])]);
    plan = buildPlan(s.criteria.stock, eps, rs as never);
    if (plan.error) throw new Error(plan.error.text.replace(/\{(\w+)\}/g, (_, k) => String(plan!.error!.vars?.[k] ?? '')));
  }
  const eps = plan ? planEndpoints(plan) : [];
  const [levels, reserved] = plan ? await Promise.all([stocks(t, skus, eps), reservations(t, skus, eps)]) : [[], []];
  const sim = simulate(sel.selection, new Map(orders.map((o) => [o.id, o])), plan, { levels, reservations: reserved });
  const waveOrders = waveOrdersOf(sim);
  if (!waveOrders.length) return { orders: 0 };
  const res = await launchWave(t, { strategyId: s.id, strategyName: s.name, scheduled: true, orders: waveOrders });
  return { orders: sim.sent.orders, lines: sim.sent.lines, units: sim.sent.units, waveId: res.wave.id };
}

export const GET = handle(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(500, 'CRON_SECRET is not set');
  if (req.headers.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');

  const db = await ready();
  const now = new Date();
  const from = new Date(now.getTime() - WINDOW_MS);
  const rows = await db<{ env: string; site_id: string; data: Strategy }[]>`
    select s.env, s.site_id, s.data from strategies s
    join tenant_config c on c.env = s.env and c.site_id = s.site_id
    where c.api_password_enc is not null and coalesce(c.data_mode, 'dynamic') = 'dynamic'
      and (s.data -> 'schedule' ->> 'enabled') = 'true'
    order by s.env, s.site_id, s.position nulls last`;

  const report: { site: string; strategy: string; slot: string; result: unknown }[] = [];
  for (const row of rows) {
    const s = row.data;
    const t = { env: row.env, siteId: row.site_id };
    for (const slot of slotsBetween(s.schedule!, from, now)) {
      // Claims the slot: a time already claimed (previous call, concurrent call) is skipped.
      const claimed = await db`
        insert into schedule_runs (env, site_id, strategy_id, slot) values (${t.env}, ${t.siteId}, ${s.id}, ${slot.key})
        on conflict do nothing returning slot`;
      if (!claimed.length) continue;
      let lastScheduledRun: Strategy['lastScheduledRun'];
      let update: Partial<Strategy> = {};
      try {
        const r = await runStrategy(t, s);
        lastScheduledRun = { at: now.toISOString(), waveId: r.waveId, orders: r.orders };
        if (r.waveId) update = { status: 'Active', lastExecuted: now.toISOString(), lastWave: { orders: r.orders, lines: r.lines!, units: r.units! } };
      } catch (e) {
        lastScheduledRun = { at: now.toISOString(), error: (e as Error).message.slice(0, 300) };
      }
      await db`
        update strategies set data = data || ${db.json({ ...update, lastScheduledRun } as never)}, updated_at = now()
        where env = ${t.env} and site_id = ${t.siteId} and id = ${s.id}`;
      report.push({ site: `${t.env}/${t.siteId}`, strategy: s.id, slot: slot.key, result: lastScheduledRun });
    }
  }
  await db`delete from schedule_runs where created_at < now() - interval '30 days'`;
  return json({ ok: true, at: now.toISOString(), runs: report });
});
