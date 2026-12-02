// Screen 3: orders selected for the wave, in priority order. Orders can be removed, added (from the loaded
// orders), moved (drag and drop, arrows, or priority number) and their lines included or left out.
import React, { useMemo, useState } from 'react';
import type { OrderSummary, Selection, WaveCriteria } from '../types';
import type { Options } from '../services/selection';
import { candidateLines, selectionTotals } from '../services/selection';
import { fmtDay, fmtOrderDate } from './CriteriaScreen';
import { OsBadge, OsButton, OsCheckbox, OsIcon } from './os';
import { num, t } from '../services/i18n';

const PAGE = 100;

export const SelectionScreen: React.FC<{
  selection: Selection;
  onChange: (s: Selection) => void;
  orders: OrderSummary[];
  criteria: WaveCriteria;
  options: Options;
  itemNames?: Record<string, string>;
  /** Rebuilds the selection from the criteria. */
  onReset: () => void;
}> = ({ selection, onChange, orders, criteria, options, itemNames = {}, onReset }) => {
  const byId = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const totals = selectionTotals(selection, byId);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);

  const ids = selection.orderIds;
  const matchesItem = (sku: string, q: string) => sku.toLowerCase().includes(q) || (itemNames[sku] ?? '').toLowerCase().includes(q);
  const channelName = (id?: string) => options.channels.find((c) => c.id === id)?.name ?? id ?? '—';

  const moveTo = (id: string, index: number) => {
    const next = ids.filter((x) => x !== id);
    next.splice(Math.max(0, Math.min(next.length, index)), 0, id);
    onChange({ ...selection, orderIds: next });
  };
  const remove = (toRemove: Set<string>) => {
    const lineIds = { ...selection.lineIds };
    toRemove.forEach((id) => delete lineIds[id]);
    onChange({ orderIds: ids.filter((x) => !toRemove.has(x)), lineIds });
    setChecked(new Set());
  };
  const toggleLine = (orderId: string, lineId: string) => {
    const cur = selection.lineIds[orderId] ?? [];
    const next = cur.includes(lineId) ? cur.filter((x) => x !== lineId) : [...cur, lineId];
    // The last line cannot be left out: remove the order instead.
    if (next.length) onChange({ ...selection, lineIds: { ...selection.lineIds, [orderId]: next } });
  };

  const pick = useMemo(() => candidateLines(criteria, itemNames), [criteria, itemNames]);
  const addable = useMemo(() => {
    const inSel = new Set(ids);
    const q = addQuery.trim().toLowerCase();
    return orders
      .filter((o) => !inSel.has(o.id))
      .filter((o) => !q || o.id.toLowerCase().includes(q) || (o.customer ?? '').toLowerCase().includes(q) || o.lines.some((l) => matchesItem(l.sku, q)));
  }, [orders, ids, addQuery, itemNames]);
  const add = (o: OrderSummary, top = false) => {
    const lines = pick(o) ?? o.lines;
    onChange({
      orderIds: top ? [o.id, ...ids] : [...ids, o.id],
      lineIds: { ...selection.lineIds, [o.id]: lines.map((l) => l.id) },
    });
  };

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return ids
      .map((id, i) => ({ id, priority: i + 1, o: byId.get(id) }))
      .filter((r): r is { id: string; priority: number; o: OrderSummary } => !!r.o)
      .filter((r) => !q || r.id.toLowerCase().includes(q) || (r.o.customer ?? '').toLowerCase().includes(q) || r.o.lines.some((l) => matchesItem(l.sku, q)));
  }, [ids, byId, filter, itemNames]);
  const missing = ids.filter((id) => !byId.has(id));

  const allChecked = visible.length > 0 && visible.every((r) => checked.has(r.id));

  return (
    <div className="os-col">
      <section className="os-card flush">
        <div className="os-card-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div className="os-row" style={{ gap: 24 }}>
            <div className="os-kpi"><span className="l">{t('Orders')}</span><span className="v">{num(totals.orders)}</span></div>
            <div className="os-kpi"><span className="l">{t('Lines')}</span><span className="v">{num(totals.lines)}</span></div>
            <div className="os-kpi"><span className="l">{t('Units')}</span><span className="v">{num(totals.units)}</span></div>
          </div>
          <div className="os-row">
            <OsButton kind="secondary" icon="refresh" onClick={() => { if (window.confirm(t('Rebuild the list from the criteria? Your changes will be lost.'))) onReset(); }}>
              {t('Rebuild from criteria')}
            </OsButton>
            <OsButton kind="secondary" icon="add" onClick={() => setAdding((v) => !v)}>{t('Add orders')}</OsButton>
          </div>
        </div>

        {adding && (
          <div className="os-col" style={{ padding: '0 16px 16px', gap: 8 }}>
            <div className="os-row" style={{ flexWrap: 'nowrap' }}>
              <input className="os-input" style={{ flex: 1 }} autoFocus placeholder={t('Search an order, a customer or an item')} aria-label={t('Search')} value={addQuery} onChange={(e) => setAddQuery(e.target.value)} />
              <OsButton kind="tertiary" round icon="close" aria-label={t('Close')} title={t('Close')} onClick={() => setAdding(false)} />
            </div>
            <div className="os-table-wrap" style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border-primary)', borderRadius: 8 }}>
              <table className="os-table">
                <thead>
                  <tr>
                    <th>{t('Order')}</th>
                    <th>{t('Date')}</th>
                    <th>{t('Sales channel')}</th>
                    <th>{t('Customer')}</th>
                    <th className="r">{t('Lines')}</th>
                    <th>{t('Criteria')}</th>
                    <th className="r">{t('Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {addable.slice(0, 50).map((o) => (
                    <tr key={o.id}>
                      <td className="os-label-m">{o.id}</td>
                      <td>{fmtOrderDate(o.date)}</td>
                      <td>{channelName(o.channel)}</td>
                      <td>{o.customer ?? '—'}</td>
                      <td className="r">{o.lines.length}</td>
                      <td>{pick(o) ? <OsBadge text={t('Meets them')} color="green" /> : <OsBadge text={t('Outside criteria')} color="grey" />}</td>
                      <td className="r" style={{ whiteSpace: 'nowrap' }}>
                        <OsButton kind="tertiary" color="brand" onClick={() => add(o, true)}>{t('Add first')}</OsButton>
                        <OsButton kind="tertiary" color="brand" icon="add" onClick={() => add(o)}>{t('Add')}</OsButton>
                      </td>
                    </tr>
                  ))}
                  {!addable.length && <tr><td colSpan={7} className="os-empty">{t('No other loaded order.')}</td></tr>}
                </tbody>
              </table>
            </div>
            {addable.length > 50 && <span className="os-hint">{t('{count} orders found, first 50 shown: refine the search.', { count: addable.length })}</span>}
          </div>
        )}

        <div className="os-row" style={{ padding: '0 16px 8px', justifyContent: 'space-between' }}>
          <input className="os-input" style={{ width: 320 }} placeholder={t('Filter the list')} aria-label={t('Filter the list')} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <OsButton kind="secondary" color="red" icon="trash" disabled={!checked.size} onClick={() => remove(checked)}>
            {t('Remove {count} order(s)', { count: checked.size })}
          </OsButton>
        </div>

        {missing.length > 0 && (
          <p className="os-label-s t-secondary" style={{ margin: 0, padding: '0 16px 8px' }}>
            {t('{count} order(s) of the list are no longer in the loaded orders (status changed): they will not be sent.', { count: missing.length })}
          </p>
        )}

        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}><OsCheckbox checked={allChecked} onChange={(v) => setChecked(v ? new Set(visible.map((r) => r.id)) : new Set())} /></th>
                <th style={{ width: 32 }} aria-label={t('Move')} />
                <th style={{ width: 90 }}>{t('Priority')}</th>
                <th>{t('Order')}</th>
                <th>{t('Date')}</th>
                <th>{t('Sales channel')}</th>
                <th>{t('Customer')}</th>
                <th>{t('Promised delivery')}</th>
                <th className="r">{t('Lines')}</th>
                <th className="r">{t('Units')}</th>
                <th className="r">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, shown).map(({ id, priority, o }) => {
                const keep = new Set(selection.lineIds[id] ?? o.lines.map((l) => l.id));
                const kept = o.lines.filter((l) => keep.has(l.id));
                const isOpen = open.has(id);
                return (
                  <React.Fragment key={id}>
                    <tr
                      className={[dragId === id ? 'dragging' : '', overId === id && dragId !== id ? 'drop-target' : ''].join(' ')}
                      draggable={armed === id}
                      onDragStart={(e) => { setDragId(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); }}
                      onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(id); } }}
                      onDrop={(e) => { e.preventDefault(); if (dragId && dragId !== id) moveTo(dragId, ids.indexOf(id)); setDragId(null); setOverId(null); setArmed(null); }}
                      onDragEnd={() => { setDragId(null); setOverId(null); setArmed(null); }}
                    >
                      <td><OsCheckbox checked={checked.has(id)} onChange={(v) => { const n = new Set(checked); v ? n.add(id) : n.delete(id); setChecked(n); }} /></td>
                      <td>
                        <span className="drag-handle" role="button" tabIndex={0} title={t('Drag to change the priority (or Alt + arrows)')} aria-label={t('Move')}
                          onMouseDown={() => setArmed(id)} onMouseUp={() => setArmed(null)}
                          onKeyDown={(e) => {
                            if (!e.altKey) return;
                            if (e.key === 'ArrowUp') { e.preventDefault(); moveTo(id, priority - 2); }
                            if (e.key === 'ArrowDown') { e.preventDefault(); moveTo(id, priority); }
                          }}>
                          <OsIcon icon="drag" size="s" />
                        </span>
                      </td>
                      <td>
                        <input key={`${id}-${priority}`} className="os-input num" style={{ width: 70 }} type="number" min={1} max={ids.length} defaultValue={priority}
                          aria-label={t('Priority of {order}', { order: id })}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                          onBlur={(e) => { const p = Math.round(Number(e.target.value)); if (p >= 1 && p !== priority) moveTo(id, p - 1); else e.target.value = String(priority); }} />
                      </td>
                      <td>
                        <button type="button" className="os-btn tertiary brand" style={{ padding: '2px 4px', minHeight: 0 }} aria-expanded={isOpen}
                          onClick={() => { const n = new Set(open); isOpen ? n.delete(id) : n.add(id); setOpen(n); }}>
                          <OsIcon icon={isOpen ? 'chevron-down' : 'chevron-right'} size="s" />
                          {id}
                        </button>
                      </td>
                      <td>{fmtOrderDate(o.date)}</td>
                      <td>{channelName(o.channel)}</td>
                      <td>{o.customer ?? '—'}</td>
                      <td>{fmtDay(o.promisedDate)}</td>
                      <td className="r">{kept.length < o.lines.length ? `${kept.length} / ${o.lines.length}` : kept.length}</td>
                      <td className="r">{kept.reduce((n, l) => n + l.quantity, 0)}</td>
                      <td className="r" style={{ whiteSpace: 'nowrap' }}>
                        <OsButton kind="tertiary" round icon="flash" title={t('Put first')} aria-label={t('Put first')} disabled={priority === 1} onClick={() => moveTo(id, 0)} />
                        <OsButton kind="tertiary" round icon="chevron-down" style={{ transform: 'rotate(180deg)' }} title={t('Move up')} aria-label={t('Move up')} disabled={priority === 1} onClick={() => moveTo(id, priority - 2)} />
                        <OsButton kind="tertiary" round icon="chevron-down" title={t('Move down')} aria-label={t('Move down')} disabled={priority === ids.length} onClick={() => moveTo(id, priority)} />
                        <OsButton kind="tertiary" color="red" round icon="trash" title={t('Remove from the wave')} aria-label={t('Remove from the wave')} onClick={() => remove(new Set([id]))} />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="detail">
                        <td />
                        <td colSpan={10}>
                          <table className="os-table">
                            <thead>
                              <tr>
                                <th style={{ width: 40 }}>{t('In wave')}</th>
                                <th>{t('Item code')}</th>
                                <th>{t('Item title')}</th>
                                <th>{t('Status')}</th>
                                <th>{t('Stock point')}</th>
                                <th className="r">{t('Quantity')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {o.lines.map((l) => (
                                <tr key={l.id} className={keep.has(l.id) ? '' : 'muted'}>
                                  <td><OsCheckbox checked={keep.has(l.id)} onChange={() => toggleLine(id, l.id)} /></td>
                                  <td className="os-label-m" title={t('Line {id}', { id: l.id })}>{l.sku}</td>
                                  <td>{itemNames[l.sku] ?? <span className="t-secondary">—</span>}</td>
                                  <td>{l.status}</td>
                                  <td>{l.endpointId ?? '—'}</td>
                                  <td className="r">{l.quantity}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {!visible.length && <tr><td colSpan={11} className="os-empty">{ids.length ? t('No order matches the filter.') : t('The wave is empty: add orders or change the criteria.')}</td></tr>}
            </tbody>
          </table>
        </div>
        {visible.length > shown && (
          <div className="os-row" style={{ justifyContent: 'center', padding: 8 }}>
            <OsButton kind="tertiary" color="brand" onClick={() => setShown((n) => n + PAGE)}>{t('Show {count} more', { count: Math.min(PAGE, visible.length - shown) })}</OsButton>
          </div>
        )}
      </section>
    </div>
  );
};
