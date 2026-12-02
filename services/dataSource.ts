// Data source of the app, chosen in the settings tab (saved per environment + site ID):
//  - static: sample orders generated in the browser, strategies and waves kept in the browser;
//  - dynamic: OneStock API through the Vercel functions, settings, strategies and waves in the database.
// VITE_DATA_MODE only sets the default mode of a site that has none saved.
import type { Dataset, Endpoint, LaunchResult, NewWave, OrderLine, Reservation, Ruleset, Settings, SettingsUpdate, StockData, StockLevel, Strategy, Wave } from '../types';
import { api } from './api';
import type { HostContext } from './context';
import { LANG } from './i18n';
import { emptyCriteria } from './selection';

export type DataMode = 'static' | 'dynamic';
export const DEFAULT_MODE: DataMode = import.meta.env.VITE_DATA_MODE === 'dynamic' ? 'dynamic' : 'static';

export interface DataSource {
  mode: DataMode;
  context: HostContext | null;
  loadDataset(): Promise<Dataset>;
  /** Stock levels of items at stock points. */
  /** Stock on hand and stock location reservations; `reservationsError` when the reservations could not be read. */
  loadStocks(skus: string[], endpoints: string[]): Promise<StockData & { reservationsError?: string }>;
  getSettings(): Promise<Settings>;
  saveSettings(s: SettingsUpdate): Promise<void>;
  listStrategies(): Promise<Strategy[]>;
  saveStrategy(s: Strategy): Promise<void>;
  deleteStrategy(id: string): Promise<void>;
  /** Saves the display order of the strategies. */
  reorderStrategies(ids: string[]): Promise<void>;
  /** Waves launched, newest first. */
  listWaves(): Promise<Wave[]>;
  /** Saves a wave and moves its order lines to the status after launch (settings). */
  launch(wave: NewWave): Promise<LaunchResult>;
  /** Deletes the waves created before a day (YYYY-MM-DD), or all of them; returns the number deleted. */
  purgeWaves(before: string | null): Promise<number>;
}

/* ------------------------------------------------------------------ static ------------------------------------------------------------------ */

const STATIC_KEY = 'christofle-waves.static-data';
const STATIC_STATUSES = ['new', 'pending'];

type StaticStore = {
  strategies?: Strategy[];
  waves?: Wave[];
  lineStatuses?: string[];
  launchStatus?: string;
  /** Status of sample order lines changed by a launch. */
  lineStatusChanges?: Record<string, string>;
};

function readStore(): StaticStore {
  try {
    return JSON.parse(localStorage.getItem(STATIC_KEY) || '{}') as StaticStore;
  } catch {
    return {};
  }
}

let memory: StaticStore | undefined;
const store = () => (memory ||= readStore());
const save = (s: StaticStore) => {
  memory = s;
  try {
    localStorage.setItem(STATIC_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: edits last for the session only */
  }
};

const ITEMS: [string, string][] = [
  ['MAL-FT-01', 'Fourchette de table Malmaison'],
  ['MAL-CT-01', 'Couteau de table Malmaison'],
  ['MAL-CS-01', 'Cuillère à soupe Malmaison'],
  ['MOOD-24', 'Coffret Mood 24 pièces'],
  ['MOOD-6', 'Coffret Mood 6 pièces'],
  ['UNI-VASE-M', 'Vase Uni moyen modèle'],
  ['ALB-TIM-01', 'Timbale Albi argent massif'],
  ['OH-BRAC-01', 'Bracelet OH de Christofle'],
  ['JAP-PLAT-01', 'Plat rond Jardin d’Eden'],
  ['PERLES-CF-6', 'Cuillères à café Perles x6'],
  ['VERT-BOUG-01', 'Bougeoir Vertigo'],
  ['MADD-FLUTE-2', 'Flûtes à champagne Madison x2'],
];
const CHANNELS = ['ecom-fr', 'ecom-us', 'store-paris', 'b2b'];
const CUSTOMERS = ['Claire Martin', 'Hugo Bernard', 'Emma Dubois', 'James Wilson', 'Sofia Rossi', 'Léa Petit', 'Noah Laurent', 'Olivia Smith', 'Hôtel Lutetia', 'Maison Lenôtre'];
const COUNTRIES = ['FR', 'FR', 'FR', 'US', 'DE', 'IT', 'GB', 'BE'];
const CARRIERS = ['colissimo', 'dhl_express', 'ups', 'chronopost'];

/** Sample orders, stable from one load to the next: 60 orders over the last 10 days. */
function sampleLines(): OrderLine[] {
  const lines: OrderLine[] = [];
  const now = new Date();
  for (let i = 0; i < 60; i++) {
    const orderId = `CHR-${String(240100 + i * 7)}`;
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (i % 10), 8 + ((i * 5) % 12), (i * 13) % 60).toISOString();
    const channel = CHANNELS[i % 7 === 0 ? 3 : i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0];
    const customer = CUSTOMERS[i % CUSTOMERS.length];
    const country = channel === 'ecom-us' ? 'US' : COUNTRIES[i % COUNTRIES.length];
    const carrier = channel === 'store-paris' ? 'store_pickup' : CARRIERS[i % CARRIERS.length];
    const types = channel === 'store-paris' ? ['ckc'] : channel === 'b2b' ? ['b2b'] : ['ffs'];
    const count = 1 + ((i * 3) % 4);
    for (let j = 0; j < count; j++) {
      const [sku] = ITEMS[(i * 5 + j * 3) % ITEMS.length];
      lines.push({
        id: `${orderId}-${j + 1}`,
        orderId,
        sku,
        quantity: channel === 'b2b' ? 6 + ((i + j) % 4) * 6 : 1 + ((i + j) % 3 === 0 ? 1 : 0),
        status: (i + j) % 6 === 0 ? 'pending' : 'new',
        date,
        channel,
        orderTypes: types,
        customer: `${customer} <${customer.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com>`,
        endpointId: (i + j) % 4 === 0 ? 'wh-yainville' : 'wh-paris',
        country,
        carrier,
        ...(i % 3 === 0 ? { reservationRank: `${String.fromCharCode(65 + (i % 4))}${String(1000 + i * 37).slice(-4)}` } : {}),
        promisedDate: new Date(new Date(date).getTime() + (carrier === 'dhl_express' || carrier === 'chronopost' ? 1 : 3 + (i % 3)) * 86_400_000).toISOString().slice(0, 10),
        info: {
          order: { gift_wrapping: i % 4 === 0 ? 'yes' : 'no', engraving: (i + j) % 9 === 0, vip: i % 6 === 0 },
          customer: { loyalty: ['gold', 'silver', 'none'][i % 3] },
          item: { engraving_text: (i + j) % 9 === 0 ? 'A.M.' : '' },
          destination: { country },
          carrier: { name: carrier },
        },
      });
    }
  }
  return lines;
}

const ENDPOINTS: Endpoint[] = [
  { id: 'wh-paris', name: 'Entrepôt Paris Nord', classification: { endpoint_type: ['warehouse'], region: ['idf'] } },
  { id: 'wh-yainville', name: 'Manufacture Yainville', classification: { endpoint_type: ['warehouse'], region: ['normandie'] } },
  { id: 'store-royale', name: 'Boutique Paris Royale', classification: { endpoint_type: ['store'], region: ['idf'] } },
];

/** Sample OMS orchestration rulesets (same shape as POST /rulesets: rules with filter, sort_criteria, max). */
const RULESETS: Ruleset[] = [
  {
    id: 'rs-ecom',
    name: 'E-commerce standard',
    rules: [
      { name: 'Entrepôts, commande complète', filter: { classification: [{ endpoint_type: [['warehouse']] }] }, sort_criteria: [{ sort_by: 'stock', desc: true }], max: 1 },
      { name: 'Entrepôts et boutiques, éclatement', filter: { classification: [{ endpoint_type: [['warehouse'], ['store']] }] }, sort_criteria: [{ sort_by: 'distance' }], max: 2 },
    ],
  },
];

/** Sample stock: stable per item and stock point, some items out of stock in Paris. */
function sampleStocks(): StockLevel[] {
  return ITEMS.flatMap(([sku], i) => [
    { endpointId: 'wh-paris', sku, quantity: i % 4 === 1 ? 0 : 3 + ((i * 7) % 9) },
    { endpointId: 'wh-yainville', sku, quantity: 10 + ((i * 5) % 30) },
    { endpointId: 'store-royale', sku, quantity: i % 3 },
    // Incoming stock (counted only when the "in transit" stock type is chosen).
    ...(i % 4 === 1 ? [{ endpointId: 'wh-paris', sku, quantity: 20, type: 'in_transit' }] : []),
  ]);
}

/** Sample reservations held by orders that are not in the loaded statuses (they reduce the available stock). */
const sampleReservations = (): Reservation[] =>
  ITEMS.slice(0, 6).map(([sku], i) => ({ endpointId: i % 2 ? 'wh-yainville' : 'wh-paris', sku, orderId: `CHR-OTHER-${i}`, quantity: 2 }));

const sampleStrategies = (): Strategy[] => [
  {
    id: 'ST-sample-express',
    name: 'Express et VIP',
    description: 'Commandes VIP ou livrées en express, les plus anciennes d’abord.',
    status: 'Draft',
    criteria: {
      ...emptyCriteria(STATIC_STATUSES),
      order: { statuses: ['new'], carriers: ['dhl_express', 'chronopost'] },
      orGroups: [{ statuses: ['new'], infoConditions: [{ id: 'vip', source: 'order', field: 'vip', type: 'boolean', operator: 'eq', values: ['true'] }] }],
      maxOrders: 30,
      stock: { source: 'ruleset', rulesetId: 'rs-ecom', rulesetName: 'E-commerce standard', endpoints: [], sort: 'priority', rule: 'complete', uncovered: 'exclude' },
    },
  },
  {
    id: 'ST-sample-ecom',
    name: 'E-commerce France J-1',
    description: 'Commandes e-commerce France de la veille et avant, mono-ligne en premier.',
    status: 'Draft',
    criteria: {
      ...emptyCriteria(STATIC_STATUSES),
      order: { statuses: ['new', 'pending'], salesChannels: ['ecom-fr'], orderDate: { mode: 'relative', fromDays: 30, toDays: 1 } },
      sort: [
        { id: 'lines', field: 'lineCount', direction: 'asc' },
        { id: 'date', field: 'date', direction: 'asc' },
      ],
      maxOrders: 50,
    },
  },
];

export const staticSource: DataSource = {
  mode: 'static',
  context: null,
  async loadDataset() {
    const s = store();
    const statuses = s.lineStatuses ?? STATIC_STATUSES;
    const names = Object.fromEntries(ITEMS);
    return {
      lines: sampleLines()
        .map((l) => ({ ...l, status: s.lineStatusChanges?.[l.id] ?? l.status }))
        .filter((l) => statuses.includes(l.status)),
      itemNames: names,
      endpoints: ENDPOINTS,
      rulesets: RULESETS,
      stockTypes: [{ id: 'on_hand', name: 'on_hand' }, { id: 'in_transit', name: 'in_transit' }, { id: 'showroom', name: 'Showroom' }],
      statusOptions: statuses,
      salesChannels: [
        { id: 'ecom-fr', name: 'E-commerce France' },
        { id: 'ecom-us', name: 'E-commerce US' },
        { id: 'store-paris', name: 'Boutique Paris Royale' },
        { id: 'b2b', name: 'B2B / Hôtellerie' },
      ],
    };
  },
  async loadStocks(skus, endpoints) {
    const keep = (x: { sku: string; endpointId: string }) => skus.includes(x.sku) && endpoints.includes(x.endpointId);
    return { levels: sampleStocks().filter(keep), reservations: sampleReservations().filter(keep) };
  },
  async getSettings() {
    const s = store();
    return { apiUser: '', hasPassword: false, connected: false, tokenAt: null, lineStatuses: s.lineStatuses ?? STATIC_STATUSES, launchStatus: s.launchStatus ?? 'released' };
  },
  async saveSettings(u) {
    const s = store();
    save({ ...s, ...(u.lineStatuses ? { lineStatuses: u.lineStatuses } : {}), ...(u.launchStatus !== undefined ? { launchStatus: u.launchStatus.trim() } : {}) });
  },
  async listStrategies() {
    return store().strategies ?? sampleStrategies();
  },
  async saveStrategy(st) {
    const list = store().strategies ?? sampleStrategies();
    const next = list.some((x) => x.id === st.id) ? list.map((x) => (x.id === st.id ? st : x)) : [...list, st];
    save({ ...store(), strategies: next });
  },
  async deleteStrategy(id) {
    save({ ...store(), strategies: (store().strategies ?? sampleStrategies()).filter((x) => x.id !== id) });
  },
  async reorderStrategies(ids) {
    const list = store().strategies ?? sampleStrategies();
    const rank = new Map(ids.map((id, i) => [id, i]));
    save({ ...store(), strategies: [...list].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)) });
  },
  async listWaves() {
    return store().waves ?? [];
  },
  async launch(w) {
    const s = store();
    const target = s.launchStatus ?? 'released';
    const now = new Date();
    const lines = w.orders.flatMap((o) => o.lines);
    const wave: Wave = {
      ...w,
      orders: [...w.orders].sort((a, b) => a.priority - b.priority),
      id: `WAVE-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${now.getTime().toString(36).slice(-5).toUpperCase()}`,
      createdAt: now.toISOString(),
      statusUpdate: target ? { target, updated: lines.length, failed: [] } : null,
    };
    const changes = { ...(s.lineStatusChanges ?? {}) };
    if (target) lines.forEach((l) => (changes[l.id] = target));
    save({ ...s, waves: [wave, ...(s.waves ?? [])], lineStatusChanges: changes });
    return { wave, target, updated: target ? lines.length : 0, failed: 0 };
  },
  async purgeWaves(before) {
    const s = store();
    const list = s.waves ?? [];
    const kept = before ? list.filter((w) => w.createdAt.slice(0, 10) >= before) : [];
    // Purging every wave also puts the sample order lines back in their first status.
    save({ ...s, waves: kept, ...(before ? {} : { lineStatusChanges: {} }) });
    return list.length - kept.length;
  },
};

/* ------------------------------------------------------------------ dynamic ------------------------------------------------------------------ */

function dynamicSource(ctx: HostContext): DataSource {
  return {
    mode: 'dynamic',
    context: ctx,
    async loadDataset() {
      const [orders, settings, salesChannels, endpoints, rulesets, stockTypes] = await Promise.all([
        api<{ lines: OrderLine[]; truncated: boolean }>(ctx, 'orders'),
        api<Settings>(ctx, 'config'),
        // Optional: without it, the channels found in the orders are offered.
        api<{ salesChannels: { id: string; name: string }[] }>(ctx, 'sales-channels').then((r) => r.salesChannels, () => []),
        // Optional: without it, the stock points found on the lines are offered.
        api<{ endpoints: Endpoint[] }>(ctx, 'endpoints').then((r) => r.endpoints, () => []),
        // Optional: the OMS orchestration rulesets offered for the stock points of a strategy.
        api<{ rulesets: Ruleset[] }>(ctx, 'rulesets').then((r) => ({ list: r.rulesets }), (e: Error) => ({ list: [] as Ruleset[], error: e.message })),
        // Optional: stock types of the site configuration.
        api<{ stockTypes: { id: string; name: string }[] }>(ctx, 'stock-types').then((r) => r.stockTypes, () => []),
      ]);
      // Item titles: optional, the SKU is shown alone when they cannot be read.
      const ids = [...new Set(orders.lines.map((l) => l.sku))];
      const itemNames = ids.length
        ? await api<{ names: Record<string, string> }>(ctx, 'items', { method: 'POST', body: { ids: ids.slice(0, 2000), lang: LANG } }).then((r) => r.names, () => ({}))
        : {};
      return { lines: orders.lines, truncated: orders.truncated, statusOptions: settings.lineStatuses, salesChannels, itemNames, endpoints,
        rulesets: rulesets.list, stockTypes, ...('error' in rulesets ? { rulesetsError: rulesets.error } : {}) };
    },
    async loadStocks(skus, endpoints) {
      if (!skus.length || !endpoints.length) return { levels: [], reservations: [] };
      const r = await api<{ stocks: StockLevel[]; reservations: Reservation[]; reservationsError?: string }>(ctx, 'stocks', {
        method: 'POST', body: { skus: skus.slice(0, 2000), endpoints: endpoints.slice(0, 50) },
      });
      return { levels: r.stocks, reservations: r.reservations ?? [], ...(r.reservationsError ? { reservationsError: r.reservationsError } : {}) };
    },
    getSettings: () => api<Settings>(ctx, 'config'),
    async saveSettings(u) {
      await api(ctx, 'config', { method: 'PUT', body: u });
    },
    async listStrategies() {
      return (await api<{ strategies: Strategy[] }>(ctx, 'strategies')).strategies;
    },
    async saveStrategy(st) {
      await api(ctx, 'strategies', { method: 'PUT', body: st });
    },
    async deleteStrategy(id) {
      await api(ctx, 'strategies', { method: 'DELETE', query: { id } });
    },
    async reorderStrategies(ids) {
      await api(ctx, 'strategies', { method: 'PATCH', body: { order: ids } });
    },
    async listWaves() {
      return (await api<{ waves: Wave[] }>(ctx, 'waves')).waves;
    },
    launch: (wave) => api<LaunchResult>(ctx, 'waves', { method: 'POST', body: wave }),
    async purgeWaves(before) {
      return (await api<{ deleted: number }>(ctx, 'waves', { method: 'DELETE', query: before ? { before } : { all: 1 } })).deleted;
    },
  };
}

export function createDataSource(mode: DataMode, ctx: HostContext | null): DataSource {
  return mode === 'dynamic' && ctx ? dynamicSource(ctx) : staticSource;
}

/** Saved mode of the site; null when none is saved or the API is unavailable (static deployment). */
export async function loadSavedMode(ctx: HostContext): Promise<DataMode | null> {
  try {
    return (await api<Settings>(ctx, 'config')).dataMode ?? null;
  } catch {
    return null;
  }
}

/** Settings stored in the database for a site (connection, mode), independent of the active mode. */
export const siteSettings = (ctx: HostContext) => ({
  get: () => api<Settings>(ctx, 'config'),
  save: (u: SettingsUpdate) => api(ctx, 'config', { method: 'PUT', body: u }),
  testConnection: (apiUser?: string, password?: string) => api(ctx, 'login', { method: 'POST', body: { apiUser, password } }),
});
