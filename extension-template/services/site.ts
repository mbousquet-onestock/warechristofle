// Calls of the screens to the extension's own API (/api/*). The OneStock credentials never reach the browser.
import type { OrderLine, SiteConfig, SiteSettings } from '../types';
import { api } from './api';
import type { HostContext } from './context';
import { LANG } from './i18n';

export const site = (ctx: HostContext) => ({
  config: () => api<SiteConfig>(ctx, 'config'),
  saveConfig: (u: { apiUser?: string; password?: string; settings?: Partial<SiteSettings> }) => api(ctx, 'config', { method: 'PUT', body: u }),
  testConnection: (apiUser?: string, password?: string) => api(ctx, 'login', { method: 'POST', body: { apiUser, password } }),
  orders: () => api<{ lines: OrderLine[]; truncated: boolean; itemNames: Record<string, string> }>(ctx, 'orders', { query: { lang: LANG } }),
  /** OneStock catalogue (api/catalog.ts). */
  endpoints: () => api<{ endpoints: { id: string; name: string; classification: Record<string, string[]> }[] }>(ctx, 'catalog', { query: { resource: 'endpoints' } }),
  itemNames: (ids: string[]) => api<{ names: Record<string, string> }>(ctx, 'catalog', { method: 'POST', query: { resource: 'items' }, body: { ids, lang: LANG } }),
  stocks: (skus: string[], endpoints: string[]) =>
    api<{ stocks: { endpointId: string; sku: string; quantity: number; type: string }[]; reservations: { endpointId: string; sku: string; orderId: string; quantity: number; stockType: string }[] }>(
      ctx, 'catalog', { method: 'POST', query: { resource: 'stocks' }, body: { skus, endpoints } }),
  /** Documents of a collection of the site (api/data.ts). */
  list: <T>(collection: string) => api<{ items: T[] }>(ctx, 'data', { query: { collection } }).then((r) => r.items),
  save: (collection: string, doc: { id: string }) => api(ctx, 'data', { method: 'PUT', query: { collection }, body: doc }),
  remove: (collection: string, id: string) => api(ctx, 'data', { method: 'DELETE', query: { collection, id } }),
});
