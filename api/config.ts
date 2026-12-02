// GET  /api/config  → connection and settings of the current site (never returns the password)
// PUT  /api/config  → save data mode, user, password, line statuses, status after launch (settings key required)
import { encrypt } from './_lib/crypto.js';
import { getConfig, ready } from './_lib/db.js';
import { body, handle, HttpError, json, requireAdmin, tenantOf } from './_lib/http.js';

export const GET = handle(async (req) => {
  const t = tenantOf(req);
  const c = await getConfig(t);
  return json({
    env: t.env,
    siteId: t.siteId,
    apiUser: c?.api_user ?? '',
    hasPassword: !!c?.api_password_enc,
    connected: !!c?.token,
    tokenAt: c?.token_at ?? null,
    lineStatuses: c?.line_statuses ?? [],
    launchStatus: c?.launch_status ?? '',
    dataMode: c?.data_mode ?? null,
    stockPointType: c?.stock_point_type ?? '',
    updatedAt: c?.updated_at ?? null,
  });
});

type Put = { apiUser?: string; password?: string; lineStatuses?: string[]; launchStatus?: string; dataMode?: 'static' | 'dynamic'; stockPointType?: string };

export const PUT = handle(async (req) => {
  requireAdmin(req);
  const t = tenantOf(req);
  const b = await body<Put>(req);
  if (b.lineStatuses && (!Array.isArray(b.lineStatuses) || b.lineStatuses.some((s) => typeof s !== 'string' || !s.trim() || s.length > 64)))
    throw new HttpError(400, 'Invalid line statuses');
  if (b.launchStatus !== undefined && (typeof b.launchStatus !== 'string' || b.launchStatus.length > 64)) throw new HttpError(400, 'Invalid launch status');
  if (b.stockPointType !== undefined && (typeof b.stockPointType !== 'string' || !/^[\w-]{0,64}$/.test(b.stockPointType.trim())))
    throw new HttpError(400, 'Invalid stock point type');
  if (b.dataMode !== undefined && !['static', 'dynamic'].includes(b.dataMode)) throw new HttpError(400, 'Invalid data mode');
  if (b.apiUser !== undefined && (typeof b.apiUser !== 'string' || b.apiUser.length > 128)) throw new HttpError(400, 'Invalid user');
  if (b.password !== undefined && (typeof b.password !== 'string' || b.password.length > 256)) throw new HttpError(400, 'Invalid password');

  const db = await ready();
  const statuses = b.lineStatuses ? [...new Set(b.lineStatuses.map((s) => s.trim()))] : null;
  const pwd = b.password ? encrypt(b.password) : null;
  const userChanged = b.apiUser !== undefined || !!b.password;
  await db`
    insert into tenant_config (env, site_id, api_user, api_password_enc, line_statuses, launch_status, data_mode)
    values (${t.env}, ${t.siteId}, ${b.apiUser ?? null}, ${pwd}, ${db.json(statuses ?? [])}, ${b.launchStatus?.trim() || null}, ${b.dataMode ?? null})
    on conflict (env, site_id) do update set
      api_user = coalesce(${b.apiUser ?? null}, tenant_config.api_user),
      api_password_enc = coalesce(${pwd}, tenant_config.api_password_enc),
      line_statuses = coalesce(${statuses ? db.json(statuses) : null}, tenant_config.line_statuses),
      data_mode = coalesce(${b.dataMode ?? null}, tenant_config.data_mode),
      launch_status = case when ${b.launchStatus !== undefined} then nullif(${b.launchStatus?.trim() ?? ''}, '') else tenant_config.launch_status end,
      stock_point_type = case when ${b.stockPointType !== undefined} then nullif(${b.stockPointType?.trim() ?? ''}, '') else tenant_config.stock_point_type end,
      token = case when ${userChanged} then null else tenant_config.token end,
      updated_at = now()`;
  return json({ ok: true });
});
