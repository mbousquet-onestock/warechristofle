// Types of the Christofle wave orchestrator.

/** Where an information field is read. */
export type InfoSource = 'order' | 'customer' | 'item' | 'destination' | 'carrier';
export type InfoValue = string | number | boolean;
export type InfoType = 'string' | 'number' | 'boolean';
export type InfoOperator = 'in' | 'not_in' | 'contains' | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'exists' | 'not_exists';

/** Condition on an information field, e.g. order information "gift" in ["yes"]. */
export interface InfoCondition {
  id: string;
  source: InfoSource;
  field: string;
  type: InfoType;
  operator: InfoOperator;
  values: string[];
}

/** Order line (OneStock line item group) loaded from the API or the sample data. */
export interface OrderLine {
  id: string;
  orderId: string;
  sku: string;
  quantity: number;
  status: string;
  /** Creation date of the order: Unix timestamp (s or ms) or ISO date. */
  date?: number | string | null;
  channel?: string;
  orderTypes?: string[];
  /** "First Last <email>". */
  customer?: string;
  /** Stock point (endpoint) of the line. */
  endpointId?: string;
  /** Destination country of the order. */
  country?: string;
  /** Reservation rank of the order in OneStock (sorted alphabetically: the smallest rank has the highest priority). */
  reservationRank?: string;
  /** Carrier of the delivery promise. */
  carrier?: string;
  /** Delivery date announced to the customer: Unix timestamp (s or ms) or ISO date. */
  promisedDate?: number | string | null;
  info?: Partial<Record<InfoSource, Record<string, InfoValue>>>;
}

/** An order with its loaded lines, as shown in the selection. */
export interface OrderSummary {
  id: string;
  date?: number | string | null;
  channel?: string;
  orderTypes: string[];
  customer?: string;
  country?: string;
  /** Reservation rank of the order in OneStock (sorted alphabetically: the smallest rank has the highest priority). */
  reservationRank?: string;
  carrier?: string;
  promisedDate?: number | string | null;
  lines: OrderLine[];
  units: number;
}

/**
 * Order creation date condition.
 * relative: from D-fromDays to D-toDays included (D = day of the run), e.g. 7 → 1 for "D-7 to D-1".
 * absolute: from / to days (YYYY-MM-DD) included; either may be empty.
 */
export type OrderDateFilter =
  | { mode: 'relative'; fromDays: number; toDays: number }
  | { mode: 'absolute'; from?: string; to?: string };

export type Range = { min?: number; max?: number };
/** Interval of texts compared alphabetically (both bounds included), or a condition on whether the value is filled in. */
export type TextRange = { min?: string; max?: string; presence?: 'filled' | 'empty' };

/** Order conditions of one group (all to be met). A removed condition is undefined. */
export interface OrderConditions {
  statuses?: string[];
  orderDate?: OrderDateFilter;
  salesChannels?: string[];
  orderTypes?: string[];
  countries?: string[];
  carriers?: string[];
  /** Order ID contains one of these comma-separated texts. */
  orderQuery?: string;
  /** Customer name or email contains one of these comma-separated texts. */
  customerQuery?: string;
  /** Number of lines of the order. */
  lineCount?: Range;
  /** Total units of the order. */
  unitCount?: Range;
  /** Reservation rank of the order: alphabetical interval, or filled in / empty. */
  reservationRank?: TextRange;
  infoConditions?: InfoCondition[];
}

/** Order line conditions: the lines of an order that enter the wave. */
export interface LineConditions {
  /** SKU contains one of these comma-separated texts (or item name in the sample data). */
  itemQuery?: string;
  /** Quantity of the line. */
  quantity?: Range;
  /** Information fields of the order item. */
  infoConditions?: InfoCondition[];
}

/** Sort key giving the priority of the orders in the wave. */
export type SortField = 'date' | 'promisedDate' | 'reservationRank' | 'channel' | 'orderType' | 'lineCount' | 'unitCount' | 'country' | 'carrier' | 'info';
export interface SortRule {
  id: string;
  field: SortField;
  direction: 'asc' | 'desc';
  /** For channel, order type, country, carrier: values in priority order; values not listed come after. */
  values?: string[];
  /** For "info": the information field. */
  infoSource?: InfoSource;
  infoField?: string;
}

/** Selection criteria of a wave: a strategy, or a manual orchestration. */
export interface WaveCriteria {
  /** Group 1 of order conditions. */
  order: OrderConditions;
  /** Other groups, combined with OR: an order is taken when it meets all the conditions of at least one group. */
  orGroups?: OrderConditions[];
  line: LineConditions;
  /** An order is taken only when all its loaded lines meet the line conditions (otherwise: at least one). */
  completeOrdersOnly: boolean;
  /** Maximum number of orders in a wave; undefined = no limit. */
  maxOrders?: number;
  /** Maximum number of units in a wave; undefined = no limit. */
  maxUnits?: number;
  sort: SortRule[];
  /** Stock search: stock points that can prepare the orders and how they are chosen; undefined = no stock check. */
  stock?: StockCriteria;
}

/**
 * Stock points of a strategy: the stock points that prepare the orders selected, used by the simulation and the
 * launch (each line is assigned to a stock point). Two ways to choose them:
 *  - manual: the stock points entered, sorted by their order in the list or by the stock they hold for the order;
 *  - ruleset: an orchestration ruleset already defined in the OMS (GET /rulesets): its rules are tried in turn,
 *    each with its stock point filter, its sort criteria and its maximum number of stock points per order.
 * Orders are served in priority order and consume the stock, so the first orders are served first.
 */
export interface StockCriteria {
  source: 'manual' | 'ruleset';
  /** manual: stock points, in priority order. */
  endpoints: string[];
  /** manual: order in which the stock points are tried for each order. */
  sort: 'priority' | 'stock';
  /** manual: complete order on one stock point, or split allowed. */
  rule: 'complete' | 'split';
  /** manual, split: maximum number of stock points per order; undefined = no limit. */
  maxSplits?: number;
  /** ruleset: OMS orchestration ruleset. */
  rulesetId?: string;
  rulesetName?: string;
  /** Order that cannot be fully served: left out of the wave, or kept with the lines that can be served. */
  uncovered: 'exclude' | 'partial';
  /** Units kept at each stock point for each item, not given to the wave. */
  safetyStock?: number;
  /** Stock types counted in the available stock (OneStock stock type: on_hand, in_transit…); undefined = on_hand. */
  stockTypes?: string[];
}

/** One step of the stock search: stock points tried for an order, how they are sorted, how many may serve it. */
export interface AllocationStep {
  name: string;
  endpoints: string[];
  sort: 'priority' | 'stock';
  /** Maximum number of stock points per order (1 = complete order on one stock point); undefined = no limit. */
  maxSplits?: number;
}

/** Stock point of the site (OneStock GET /endpoints). */
export interface Endpoint {
  id: string;
  name: string;
  /** Classification values, e.g. { endpoint_type: ["warehouse"] }. */
  classification?: Record<string, string[]>;
}

/** Orchestration ruleset of the OMS (GET /rulesets), with its rules as returned by OneStock. */
export interface Ruleset {
  id: string;
  name: string;
  rules: RulesetRule[];
}

export interface RulesetRule {
  name?: string;
  /** Stock point filter of the rule (OneStock format). */
  filter?: unknown;
  sort_criteria?: { sort_by?: string; desc?: boolean; interval?: number }[];
  min?: number;
  max?: number;
  stock_constraints?: { types?: string[] };
}

/** Stock of an item at a stock point (quantity on hand, GET /stocks). */
export interface StockLevel {
  endpointId: string;
  sku: string;
  quantity: number;
  /** OneStock stock type (on_hand, in_transit…); undefined = on_hand. */
  type?: string;
}

/** Stock reserved at a stock point for an order (GET /reserved_stocks, stock location reservations). */
export interface Reservation {
  endpointId: string;
  sku: string;
  orderId: string;
  quantity: number;
  /** Stock type of the reserved stock; undefined = on_hand. */
  stockType?: string;
}

/** Stock used by the simulation: available = quantity on hand − reservations of other orders. */
export interface StockData {
  levels: StockLevel[];
  reservations: Reservation[];
}

/** Execution days (0 = Sunday … 6 = Saturday) and times (HH:MM) in a time zone. */
export interface Schedule {
  enabled: boolean;
  days: number[];
  times: string[];
  timezone: string;
}

export interface Strategy {
  id: string;
  name: string;
  description: string;
  criteria: WaveCriteria;
  status: 'Draft' | 'Active';
  lastExecuted?: string;
  /** Figures of the last wave launched. */
  lastWave?: { orders: number; lines: number; units: number };
  createdAt?: string;
  /** Automatic runs: the wave is built and launched without review at these days and times (dynamic version). */
  schedule?: Schedule;
  /** Result of the last automatic run. */
  lastScheduledRun?: { at: string; waveId?: string; orders?: number; error?: string };
}

/** Orders kept for the wave, in priority order (index 0 = priority 1). */
export interface Selection {
  orderIds: string[];
  /** Lines of each order that enter the wave. */
  lineIds: Record<string, string[]>;
}

export interface WaveLine {
  id: string;
  sku: string;
  /** Item title when known. */
  name?: string;
  quantity: number;
  status: string;
  /** Stock point chosen by the stock search. */
  endpointId?: string;
}

export interface WaveOrder {
  orderId: string;
  priority: number;
  lines: WaveLine[];
}

export interface Wave {
  id: string;
  createdAt: string;
  strategyId?: string | null;
  strategyName: string;
  manual?: boolean;
  /** Launched by the schedule of the strategy, without review. */
  scheduled?: boolean;
  orders: WaveOrder[];
  /** Result of the order line status change; null when no status after launch is set. */
  statusUpdate: { target: string; updated: number; failed: { lineId: string; orderId: string; error: string }[] } | null;
}

export type NewWave = Pick<Wave, 'strategyId' | 'strategyName' | 'manual' | 'scheduled' | 'orders'>;
export type LaunchResult = { wave: Wave; target: string; updated: number; failed: number };

export interface Dataset {
  lines: OrderLine[];
  /** Item names (sample data only). */
  itemNames?: Record<string, string>;
  /** Order line statuses retrieved (from the settings). */
  statusOptions: string[];
  /** Sales channels of the site (OneStock GET /sales_channels); empty when unavailable. */
  salesChannels?: { id: string; name: string }[];
  /** Stock points of the site (OneStock GET /endpoints). */
  endpoints?: Endpoint[];
  /** Orchestration rulesets of the OMS (OneStock GET /rulesets). */
  rulesets?: Ruleset[];
  /** Error while reading the rulesets. */
  rulesetsError?: string;
  /** Stock types of the site (OneStock GET /configurations, key "stock"). */
  stockTypes?: { id: string; name: string }[];
  truncated?: boolean;
}

export interface Settings {
  apiUser: string;
  hasPassword: boolean;
  connected: boolean;
  tokenAt: string | null;
  lineStatuses: string[];
  /** Status given to the order lines of a wave when it is launched; empty = no change. */
  launchStatus?: string;
  /** Data source saved for the site; null when not set. */
  dataMode?: 'static' | 'dynamic' | null;
  /** endpoint_type classification of the stock points offered in the stock search; empty = all. */
  stockPointType?: string;
}

export interface SettingsUpdate {
  dataMode?: 'static' | 'dynamic';
  launchStatus?: string;
  apiUser?: string;
  password?: string;
  lineStatuses?: string[];
  stockPointType?: string;
}
