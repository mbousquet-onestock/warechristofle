// Types shared by the screens. Add the types of your extension here.

/** Settings of the site (api/config.ts), free JSON. */
export type SiteSettings = Record<string, unknown> & { lineStatuses?: string[]; stockPointType?: string };

export interface SiteConfig {
  env: string;
  siteId: string;
  apiUser: string;
  hasPassword: boolean;
  connected: boolean;
  tokenAt: string | null;
  settings: SiteSettings;
}

/** Order line (line item group) returned by GET /api/orders. */
export interface OrderLine {
  id: string;
  orderId: string;
  sku: string;
  quantity: number;
  status: string;
  date?: number | string | null;
  channel?: string;
  orderTypes?: string[];
  customer?: string;
  endpointId?: string;
  country?: string;
  carrier?: string;
  promisedDate?: number | string;
  reservationRank?: string;
  info?: Record<string, Record<string, string | number | boolean> | undefined>;
}
