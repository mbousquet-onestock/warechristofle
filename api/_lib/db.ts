// Postgres access (Vercel Postgres / Neon: DATABASE_URL or POSTGRES_URL).
import postgres from 'postgres';
import { HttpError, Tenant } from './http.js';

let client: postgres.Sql | undefined;
let schema: Promise<void> | undefined;

export function sql(): postgres.Sql {
  if (!client) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new HttpError(500, 'DATABASE_URL is not set');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    client = postgres(url, { ssl: local ? false : 'require', max: 1, prepare: false, idle_timeout: 20 });
  }
  return client;
}

/** Creates the tables on first use. */
export async function ready(): Promise<postgres.Sql> {
  const db = sql();
  schema ||= (async () => {
    await db`
      create table if not exists tenant_config (
        env text not null,
        site_id text not null,
        api_user text,
        api_password_enc text,
        token text,
        token_at timestamptz,
        line_statuses jsonb not null default '[]'::jsonb,
        launch_status text,
        data_mode text,
        updated_at timestamptz not null default now(),
        primary key (env, site_id)
      )`;
    await db`alter table tenant_config add column if not exists stock_point_type text`;
    await db`
      create table if not exists strategies (
        env text not null,
        site_id text not null,
        id text not null,
        data jsonb not null,
        position integer,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (env, site_id, id)
      )`;
    await db`
      create table if not exists item_names (
        env text not null,
        site_id text not null,
        item_id text not null,
        lang text not null,
        name text,
        updated_at timestamptz not null default now(),
        primary key (env, site_id, item_id, lang)
      )`;
    await db`
      create table if not exists schedule_runs (
        env text not null,
        site_id text not null,
        strategy_id text not null,
        slot text not null,
        created_at timestamptz not null default now(),
        primary key (env, site_id, strategy_id, slot)
      )`;
    await db`
      create table if not exists waves (
        env text not null,
        site_id text not null,
        id text not null,
        data jsonb not null,
        created_at timestamptz not null default now(),
        primary key (env, site_id, id)
      )`;
  })().catch((e) => {
    schema = undefined;
    throw e;
  });
  await schema;
  return db;
}

export type ConfigRow = {
  api_user: string | null;
  api_password_enc: string | null;
  token: string | null;
  token_at: Date | null;
  line_statuses: string[];
  launch_status: string | null;
  data_mode: 'static' | 'dynamic' | null;
  stock_point_type: string | null;
  updated_at: Date;
};

export async function getConfig(t: Tenant): Promise<ConfigRow | undefined> {
  const db = await ready();
  const rows = await db<ConfigRow[]>`
    select api_user, api_password_enc, token, token_at, line_statuses, launch_status, data_mode, stock_point_type, updated_at
    from tenant_config where env = ${t.env} and site_id = ${t.siteId}`;
  return rows[0];
}
