// Screen 2: criteria of a strategy (or of a manual orchestration): order conditions with OR groups, order line
// conditions, priority rules and wave limits, with a live preview of the orders selected.
import React, { useMemo } from 'react';
import type { InfoSource, OrderConditions, OrderSummary, Ruleset, SortField, SortRule, WaveCriteria } from '../types';
import type { Options } from '../services/selection';
import { buildSelection, orderTime, selectionTotals } from '../services/selection';
import { ConditionDef, ConditionGroup } from './Conditions';
import { INFO_SOURCES } from './InfoConditionEditor';
import { StockSection } from './StockSection';
import { StockTypesSection } from './StockTypesSection';
import { OsBadge, OsButton, OsField, OsIcon, OsSwitch, OsTag } from './os';
import { date, dateTime, num, t } from '../services/i18n';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="os-card os-col" style={{ gap: 8, padding: '12px 16px' }}>
    <div>
      <h3 className="os-label-l" style={{ margin: 0 }}>{title}</h3>
      {hint && <p className="os-label-s t-secondary" style={{ margin: '2px 0 0' }}>{hint}</p>}
    </div>
    {children}
  </section>
);

const SORT_FIELDS: { value: SortField; label: string; categorical?: boolean }[] = [
  { value: 'date', label: 'Order creation date' },
  { value: 'promisedDate', label: 'Delivery date promised to the customer' },
  { value: 'reservationRank', label: 'Reservation rank' },
  { value: 'channel', label: 'Sales channel', categorical: true },
  { value: 'orderType', label: 'Order type', categorical: true },
  { value: 'carrier', label: 'Carrier', categorical: true },
  { value: 'country', label: 'Destination country', categorical: true },
  { value: 'lineCount', label: 'Number of lines' },
  { value: 'unitCount', label: 'Number of units' },
  { value: 'info', label: 'Information field' },
];

/** Delivery date promised to the customer (day only). */
export const fmtDay = (d: OrderSummary['promisedDate']) => {
  const ms = orderTime(d);
  return ms === undefined ? '—' : date(new Date(ms));
};

export const fmtOrderDate = (d: OrderSummary['date']) => {
  const ms = orderTime(d);
  return ms === undefined ? '—' : dateTime(new Date(ms));
};

export function orderDefs(o: Options): ConditionDef[] {
  return [
    { key: 'statuses', label: t('Line status'), kind: 'list', options: o.statuses.map((s) => ({ id: s, name: s })), empty: t('No status configured') },
    { key: 'orderDate', label: t('Creation date'), kind: 'date' },
    { key: 'salesChannels', label: t('Sales channel'), kind: 'list', options: o.channels, empty: t('No sales channel found') },
    { key: 'orderTypes', label: t('Order type'), kind: 'list', options: o.orderTypes.map((v) => ({ id: v, name: v })), empty: t('No order type in the loaded orders') },
    { key: 'carriers', label: t('Carrier'), kind: 'list', options: o.carriers.map((v) => ({ id: v, name: v })), empty: t('No carrier in the loaded orders') },
    { key: 'countries', label: t('Destination country'), kind: 'list', options: o.countries.map((v) => ({ id: v, name: v })), empty: t('No country in the loaded orders') },
    { key: 'orderQuery', label: t('Order ID'), kind: 'text', placeholder: t('e.g. CHR-24') },
    { key: 'customerQuery', label: t('Customer'), kind: 'text', placeholder: t('Name or email') },
    { key: 'lineCount', label: t('Number of lines'), kind: 'range', unit: t('line(s)') },
    { key: 'unitCount', label: t('Number of units'), kind: 'range', unit: t('unit(s)') },
    { key: 'reservationRank', label: t('Reservation rank'), kind: 'textRange', values: o.reservationRanks,
      hint: t('Compared alphabetically, as OneStock sorts the ranks: the smallest rank has the highest priority.') },
  ];
}

export function lineDefs(o: Options): ConditionDef[] {
  return [
    { key: 'itemQuery', label: t('Item'), kind: 'text', placeholder: t('SKU or name') },
    { key: 'quantity', label: t('Line quantity'), kind: 'range', unit: t('unit(s)') },
  ];
}

const ORDER_INFO: InfoSource[] = ['order', 'customer', 'destination', 'carrier'];

/** Editor of the priority rules: sort keys applied in order. */
const SortEditor: React.FC<{ rules: SortRule[]; onChange: (r: SortRule[]) => void; options: Options }> = ({ rules, onChange, options }) => {
  const set = (i: number, r: SortRule) => onChange(rules.map((x, j) => (j === i ? r : x)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...rules];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const valuesOf = (f: SortField): { id: string; name: string }[] =>
    f === 'channel' ? options.channels : (f === 'orderType' ? options.orderTypes : f === 'carrier' ? options.carriers : f === 'country' ? options.countries : []).map((v) => ({ id: v, name: v }));

  return (
    <div className="os-col" style={{ gap: 8 }}>
      {rules.map((r, i) => {
        const def = SORT_FIELDS.find((f) => f.value === r.field)!;
        const ordered = def.categorical && r.values;
        const all = valuesOf(r.field);
        return (
          <div key={r.id} className="os-row" style={{ alignItems: 'flex-start', gap: 8, flexWrap: 'nowrap', borderTop: i ? '1px solid var(--border-primary)' : undefined, paddingTop: i ? 8 : 0 }}>
            <span style={{ paddingTop: 7, flex: 'none' }}><OsBadge text={i === 0 ? t('First by') : t('Then by')} color={i === 0 ? 'primary' : 'neutral'} /></span>
            <div className="os-col" style={{ flex: 1, gap: 6, minWidth: 0 }}>
              <div className="os-row" style={{ gap: 6 }}>
                <select className="os-input" style={{ width: 280 }} aria-label={t('Sort field')} value={r.field}
                  onChange={(e) => set(i, { id: r.id, field: e.target.value as SortField, direction: 'asc', ...(e.target.value === 'info' ? { infoSource: 'order', infoField: '' } : {}) })}>
                  {SORT_FIELDS.map((f) => <option key={f.value} value={f.value}>{t(f.label)}</option>)}
                </select>
                {r.field === 'info' && (
                  <>
                    <select className="os-input" style={{ width: 200 }} aria-label={t('Field')} value={r.infoSource} onChange={(e) => set(i, { ...r, infoSource: e.target.value as InfoSource })}>
                      {INFO_SOURCES.filter((s) => ORDER_INFO.includes(s.value)).map((s) => <option key={s.value} value={s.value}>{t(s.label)}</option>)}
                    </select>
                    <input className="os-input" style={{ width: 160 }} aria-label={t('Wanted field name')} placeholder={t('Field name')} list={`sort-${r.id}`} value={r.infoField ?? ''}
                      onChange={(e) => set(i, { ...r, infoField: e.target.value })} />
                    <datalist id={`sort-${r.id}`}>{[...(options.info[r.infoSource ?? 'order']?.keys() ?? [])].map((k) => <option key={k} value={k} />)}</datalist>
                  </>
                )}
                {def.categorical ? (
                  <div className="os-seg" role="group">
                    <button type="button" className={!ordered ? 'on' : ''} onClick={() => set(i, { ...r, values: undefined })}>{t('Alphabetical')}</button>
                    <button type="button" className={ordered ? 'on' : ''} onClick={() => set(i, { ...r, values: all.map((v) => v.id) })}>{t('Custom order')}</button>
                  </div>
                ) : (
                  <div className="os-seg" role="group">
                    <button type="button" className={r.direction === 'asc' ? 'on' : ''} onClick={() => set(i, { ...r, direction: 'asc' })}>
                      {r.field === 'date' ? t('Oldest first') : r.field === 'promisedDate' ? t('Earliest first') : r.field === 'reservationRank' ? t('Highest priority first (A → Z)') : t('Smallest first')}
                    </button>
                    <button type="button" className={r.direction === 'desc' ? 'on' : ''} onClick={() => set(i, { ...r, direction: 'desc' })}>
                      {r.field === 'date' ? t('Newest first') : r.field === 'promisedDate' ? t('Latest first') : r.field === 'reservationRank' ? t('Lowest priority first (Z → A)') : t('Largest first')}
                    </button>
                  </div>
                )}
              </div>
              {ordered && (
                <div className="os-row" style={{ gap: 4 }}>
                  {r.values!.map((v, k) => (
                    <OsTag key={v} color="grey">
                      <span className="muted">{k + 1}. </span>
                      {all.find((x) => x.id === v)?.name ?? v}{' '}
                      <button type="button" className="os-tag-btn" aria-label={t('Move up')} disabled={k === 0}
                        onClick={() => { const vs = [...r.values!]; [vs[k - 1], vs[k]] = [vs[k], vs[k - 1]]; set(i, { ...r, values: vs }); }}>
                        <OsIcon icon="chevron-left" size="s" />
                      </button>
                      <button type="button" className="os-tag-btn" aria-label={t('Move down')} disabled={k === r.values!.length - 1}
                        onClick={() => { const vs = [...r.values!]; [vs[k + 1], vs[k]] = [vs[k], vs[k + 1]]; set(i, { ...r, values: vs }); }}>
                        <OsIcon icon="chevron-right" size="s" />
                      </button>
                    </OsTag>
                  ))}
                  {!r.values!.length && <span className="os-label-s t-secondary">{t('No value in the loaded orders')}</span>}
                </div>
              )}
            </div>
            <div className="os-row" style={{ flex: 'none', gap: 0 }}>
              <OsButton kind="tertiary" round icon="chevron-down" style={{ transform: 'rotate(180deg)' }} title={t('Move up')} aria-label={t('Move up')} disabled={i === 0} onClick={() => move(i, -1)} />
              <OsButton kind="tertiary" round icon="chevron-down" title={t('Move down')} aria-label={t('Move down')} disabled={i === rules.length - 1} onClick={() => move(i, 1)} />
              <OsButton kind="tertiary" color="red" round icon="trash" title={t('Delete')} aria-label={t('Delete')} onClick={() => onChange(rules.filter((_, j) => j !== i))} />
            </div>
          </div>
        );
      })}
      {!rules.length && <span className="os-label-s t-secondary">{t('No rule: the orders keep the order in which they were loaded.')}</span>}
      <div>
        <OsButton kind="tertiary" color="brand" icon="add" onClick={() => onChange([...rules, { id: Math.random().toString(36).slice(2, 9), field: 'date', direction: 'asc' }])}>
          {t('Add a priority rule')}
        </OsButton>
      </div>
    </div>
  );
};

export const CriteriaScreen: React.FC<{
  manual: boolean;
  name: string;
  description: string;
  onNameChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  criteria: WaveCriteria;
  onChange: (c: WaveCriteria) => void;
  orders: OrderSummary[];
  options: Options;
  itemNames?: Record<string, string>;
  rulesets: Ruleset[];
  rulesetsError?: string | null;
  stockError?: string | null;
  /** Stock types found in the stocks read. */
  stockTypes?: string[];
  /** Stock types of the site configuration. */
  configuredStockTypes?: { id: string; name: string }[];
}> = ({ manual, name, description, onNameChange, onDescriptionChange, criteria, onChange, orders, options, itemNames, rulesets, rulesetsError, stockError, stockTypes = [], configuredStockTypes }) => {
  const result = useMemo(() => buildSelection(orders, criteria, { itemNames }), [orders, criteria, itemNames]);
  const byId = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const totals = selectionTotals(result.selection, byId);
  const oDefs = orderDefs(options);
  const groups = criteria.orGroups ?? [];
  const setGroups = (g: OrderConditions[]) => onChange({ ...criteria, orGroups: g.length ? g : undefined });
  const limit = (s: string) => (s.trim() === '' ? undefined : Math.max(1, Math.round(Number(s) || 1)));

  return (
    <div className="os-col">
      {!manual && (
        <Section title={t('Strategy')}>
          <div className="os-row" style={{ alignItems: 'flex-start' }}>
            <OsField label={t('Name')} htmlFor="cr-name">
              <input id="cr-name" className="os-input" style={{ width: 320 }} value={name} maxLength={200} onChange={(e) => onNameChange(e.target.value)} />
            </OsField>
            <OsField label={t('Description')} htmlFor="cr-desc">
              <input id="cr-desc" className="os-input" style={{ width: 480, maxWidth: '100%' }} value={description} maxLength={500} onChange={(e) => onDescriptionChange(e.target.value)} />
            </OsField>
          </div>
        </Section>
      )}

      <div className="cr-columns">
      <div className="os-col">
        <h2 className="os-title-s" style={{ margin: 0 }}>{t('Orders to process')}</h2>
      <Section title={t('Orders')} hint={t('Conditions combine with AND inside a group; an order is taken when it meets all the conditions of at least one group.')}>
        <ConditionGroup value={criteria.order} onChange={(order) => onChange({ ...criteria, order })} defs={oDefs} infoCatalog={options.info}
          infoSources={ORDER_INFO} idPrefix="g1-" empty={t('No condition: every loaded order is taken.')} />
        {groups.map((g, i) => (
          <div className="os-row" key={i} style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 8 }}>
            <span style={{ paddingTop: 7, flex: 'none' }}><OsBadge text={t('OR')} color="primary" /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <ConditionGroup value={g} onChange={(v) => setGroups(groups.map((x, j) => (j === i ? v : x)))} defs={oDefs} infoCatalog={options.info}
                infoSources={ORDER_INFO} idPrefix={`g${i + 2}-`} empty={t('Empty group: it takes every order.')} />
            </div>
            <OsButton kind="tertiary" color="red" round icon="trash" title={t('Delete group')} aria-label={t('Delete group')} onClick={() => setGroups(groups.filter((_, j) => j !== i))} />
          </div>
        ))}
        <div>
          <OsButton kind="tertiary" color="brand" icon="add" onClick={() => setGroups([...groups, {}])}>{t('Add an OR group')}</OsButton>
        </div>
      </Section>

      <Section title={t('Order lines')} hint={t('Only the lines that meet these conditions enter the wave.')}>
        <ConditionGroup value={criteria.line} onChange={(line) => onChange({ ...criteria, line })} defs={lineDefs(options)} infoCatalog={options.info}
          infoSources={['item']} idPrefix="ln-" empty={t('No condition: every line of the order is taken.')} />
        <div style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 8 }}>
          <OsSwitch checked={criteria.completeOrdersOnly} onChange={(v) => onChange({ ...criteria, completeOrdersOnly: v })} label={t('Complete orders only')} />
          <p className="os-label-s t-secondary" style={{ margin: '0 0 0 40px' }}>{t('An order is taken only when all its lines meet the line conditions.')}</p>
        </div>
      </Section>

      <Section title={t('Priority')} hint={t('Order of the orders in the wave: priority 1 is prepared first. It can be changed order by order on the next screen.')}>
        <SortEditor rules={criteria.sort} onChange={(sort) => onChange({ ...criteria, sort })} options={options} />
      </Section>

      <Section title={t('Wave size')}>
        <div className="os-row" style={{ alignItems: 'flex-start' }}>
          <OsField label={t('Maximum number of orders')} htmlFor="cr-max-o" hint={t('Empty: no limit')}>
            <input id="cr-max-o" className="os-input num" style={{ width: 140 }} type="number" min={1} value={criteria.maxOrders ?? ''} onChange={(e) => onChange({ ...criteria, maxOrders: limit(e.target.value) })} />
          </OsField>
          <OsField label={t('Maximum number of units')} htmlFor="cr-max-u" hint={t('Empty: no limit')}>
            <input id="cr-max-u" className="os-input num" style={{ width: 140 }} type="number" min={1} value={criteria.maxUnits ?? ''} onChange={(e) => onChange({ ...criteria, maxUnits: limit(e.target.value) })} />
          </OsField>
        </div>
      </Section>
      </div>

      <div className="os-col">
        <h2 className="os-title-s" style={{ margin: 0 }}>{t('Stock points')}</h2>
        <Section title={t('Stock types')} hint={t('Stock counted in the available stock of the simulation.')}>
          <StockTypesSection value={criteria.stock} onChange={(stock) => onChange({ ...criteria, stock })} seen={stockTypes} configured={configuredStockTypes} />
        </Section>
        <Section title={t('Stock points used')} hint={t('Stock points that prepare the selected orders, and how they are chosen. Applied in the simulation.')}>
          <StockSection value={criteria.stock} onChange={(stock) => onChange({ ...criteria, stock })} endpoints={options.endpoints}
            rulesets={rulesets} rulesetsError={rulesetsError} stockError={stockError} />
        </Section>
      </div>
      </div>

      <section className="os-card flush">
        <div className="os-card-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h3 className="os-label-l" style={{ margin: 0 }}>{t('Preview')}</h3>
          <div className="os-row" style={{ gap: 24 }}>
            <div className="os-kpi"><span className="l">{t('Matching orders')}</span><span className="v">{num(result.matched)}</span></div>
            <div className="os-kpi"><span className="l">{t('Orders in the wave')}</span><span className="v">{num(totals.orders)}</span></div>
            <div className="os-kpi"><span className="l">{t('Lines')}</span><span className="v">{num(totals.lines)}</span></div>
            <div className="os-kpi"><span className="l">{t('Units')}</span><span className="v">{num(totals.units)}</span></div>
          </div>
        </div>
        {result.overLimit > 0 && (
          <p className="os-label-s t-secondary" style={{ margin: 0, padding: '0 16px 8px' }}>
            {t('{count} matching order(s) left out by the wave size.', { count: result.overLimit })}
          </p>
        )}
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th className="r" style={{ width: 60 }}>{t('Priority')}</th>
                <th>{t('Order')}</th>
                <th>{t('Date')}</th>
                <th>{t('Sales channel')}</th>
                <th>{t('Promised delivery')}</th>
                <th className="r">{t('Lines')}</th>
                <th className="r">{t('Units')}</th>
              </tr>
            </thead>
            <tbody>
              {result.selection.orderIds.slice(0, 10).map((id, i) => {
                const o = byId.get(id)!;
                const keep = new Set(result.selection.lineIds[id]);
                const lines = o.lines.filter((l) => keep.has(l.id));
                return (
                  <tr key={id}>
                    <td className="r">{i + 1}</td>
                    <td className="os-label-m">{id}</td>
                    <td>{fmtOrderDate(o.date)}</td>
                    <td>{options.channels.find((c) => c.id === o.channel)?.name ?? o.channel ?? '—'}</td>
                    <td>{fmtDay(o.promisedDate)}</td>
                    <td className="r">{lines.length}</td>
                    <td className="r">{lines.reduce((n, l) => n + l.quantity, 0)}</td>
                  </tr>
                );
              })}
              {!result.selection.orderIds.length && (
                <tr><td colSpan={7} className="os-empty">{t('No order meets these criteria.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {result.selection.orderIds.length > 10 && (
          <p className="os-label-s t-secondary" style={{ margin: 0, padding: '8px 16px' }}>
            {t('First 10 orders shown; the full list is on the next screen.')}
          </p>
        )}
      </section>
    </div>
  );
};
