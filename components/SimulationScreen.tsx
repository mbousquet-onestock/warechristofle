// Screen 4 (manual launch): simulation of the orchestration before validation: the orders selected, in priority
// order, and the stock point of each line. In automatic runs (schedule) the same result is launched without review.
import React, { useState } from 'react';
import type { Simulation } from '../services/simulation';
import type { Options } from '../services/selection';
import { OsAlert, OsBadge, OsButton, OsIcon } from './os';
import { num, t } from '../services/i18n';

const PAGE = 100;

export const SimulationScreen: React.FC<{
  sim: Simulation;
  options: Options;
  itemNames?: Record<string, string>;
  stockSearch: boolean;
  stockError?: string | null;
  stockLoading?: boolean;
  reservationsError?: string | null;
  /** Removes orders from the wave (the simulation is computed again). */
  onRemove: (orderIds: string[]) => void;
}> = ({ sim, options, itemNames = {}, stockSearch, stockError, stockLoading, reservationsError, onRemove }) => {
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const epName = (id: string | null) => (id ? options.endpoints.find((e) => e.id === id)?.name ?? id : null);

  return (
    <div className="os-col">
      {!stockSearch && (
        <OsAlert>{t('This strategy has no stock points: the stock point shown is the one already set on the line in OneStock.')}</OsAlert>
      )}
      {stockLoading && <OsAlert>{t('Reading the stocks…')}</OsAlert>}
      {stockError && <OsAlert color="red">{t('The stocks could not be read: {error}', { error: stockError })}</OsAlert>}
      {stockSearch && reservationsError && (
        <OsAlert color="orange">{t('The stock reservations could not be read: the stock on hand is used without deducting them. {error}', { error: reservationsError })}</OsAlert>
      )}
      {stockSearch && (
        <p className="os-label-s t-secondary" style={{ margin: 0 }}>
          {t('Available stock = stock on hand − stock reserved at the stock point for other orders − safety stock. Orders are served in priority order and each order served uses the stock.')}
        </p>
      )}

      <section className="os-card flush">
        <div className="os-card-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <h3 className="os-label-l" style={{ margin: 0 }}>{t('Orchestration simulation')}</h3>
          <div className="os-row" style={{ gap: 24 }}>
            <div className="os-kpi"><span className="l">{t('Orders sent')}</span><span className="v">{num(sim.sent.orders)}</span></div>
            <div className="os-kpi"><span className="l">{t('Lines')}</span><span className="v">{num(sim.sent.lines)}</span></div>
            <div className="os-kpi"><span className="l">{t('Units')}</span><span className="v">{num(sim.sent.units)}</span></div>
            <div className="os-kpi"><span className="l">{t('Partial orders')}</span><span className="v">{num(sim.partial)}</span></div>
            <div className="os-kpi"><span className="l">{t('Orders left out')}</span><span className="v">{num(sim.excluded)}</span></div>
          </div>
        </div>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>{t('Stock point')}</th>
                <th className="r">{t('Orders')}</th>
                <th className="r">{t('Lines')}</th>
                <th className="r">{t('Units')}</th>
              </tr>
            </thead>
            <tbody>
              {sim.byEndpoint.map((e) => (
                <tr key={e.endpointId}>
                  <td className="os-label-m">{epName(e.endpointId || null) ?? <span className="t-secondary">{t('No stock point')}</span>}</td>
                  <td className="r">{num(e.orders)}</td>
                  <td className="r">{num(e.lines)}</td>
                  <td className="r">{num(e.units)}</td>
                </tr>
              ))}
              {!sim.byEndpoint.length && <tr><td colSpan={4} className="os-empty">{t('No line can be sent.')}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="os-card flush">
        <div className="os-card-head"><h3 className="os-label-l" style={{ margin: 0 }}>{t('Orders and stock points')}</h3></div>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th className="r" style={{ width: 70 }}>{t('Priority')}</th>
                <th>{t('Order')}</th>
                <th>{t('Result')}</th>
                <th>{t('Stock points')}</th>
                <th>{t('Rule')}</th>
                <th className="r">{t('Lines sent')}</th>
                <th className="r">{t('Units')}</th>
                <th className="r" style={{ width: 60 }}>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {sim.orders.slice(0, shown).map((o) => {
                const kept = o.lines.filter((l) => l.kept);
                const eps = [...new Set(kept.map((l) => l.endpointId))];
                const isOpen = open.has(o.id);
                return (
                  <React.Fragment key={o.id}>
                    <tr className={kept.length ? '' : 'muted'}>
                      <td className="r">{o.priority}</td>
                      <td>
                        <button type="button" className="os-btn tertiary brand" style={{ padding: '2px 4px', minHeight: 0 }} aria-expanded={isOpen}
                          onClick={() => { const n = new Set(open); isOpen ? n.delete(o.id) : n.add(o.id); setOpen(n); }}>
                          <OsIcon icon={isOpen ? 'chevron-down' : 'chevron-right'} size="s" />
                          {o.id}
                        </button>
                      </td>
                      <td>
                        {!kept.length ? <OsBadge text={t('Left out: no stock')} color="red" />
                          : kept.length < o.lines.length ? <OsBadge text={t('Partial')} color="orange" />
                          : <OsBadge text={t('Complete')} color="green" />}
                      </td>
                      <td>{eps.map((e) => epName(e) ?? t('No stock point')).join(', ') || '—'}</td>
                      <td className="t-secondary">{o.step ? (o.step === 'manual' ? t('Stock points entered') : o.step) : '—'}</td>
                      <td className="r">{kept.length < o.lines.length ? `${kept.length} / ${o.lines.length}` : kept.length}</td>
                      <td className="r">{kept.reduce((n, l) => n + l.line.quantity, 0)}</td>
                      <td className="r">
                        <OsButton kind="tertiary" color="red" round icon="trash" title={t('Remove from the wave')} aria-label={t('Remove {order} from the wave', { order: o.id })}
                          onClick={() => onRemove([o.id])} />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="detail">
                        <td />
                        <td colSpan={7}>
                          <table className="os-table">
                            <thead>
                              <tr>
                                <th>{t('Item code')}</th>
                                <th>{t('Item title')}</th>
                                <th className="r">{t('Quantity')}</th>
                                {stockSearch && <th className="r" title={t('Stock available for this order at the stock point, after the orders with a higher priority.')}>{t('Available stock')}</th>}
                                <th>{t('Stock point')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {o.lines.map((l) => (
                                <tr key={l.line.id} className={l.kept ? '' : 'muted'}>
                                  <td className="os-label-m" title={t('Line {id}', { id: l.line.id })}>{l.line.sku}</td>
                                  <td>{itemNames[l.line.sku] ?? <span className="t-secondary">—</span>}</td>
                                  <td className="r">{l.line.quantity}</td>
                                  {stockSearch && <td className="r">{l.available ?? '—'}</td>}
                                  <td>{l.kept ? epName(l.endpointId) ?? t('No stock point') : <span className="t-secondary">{t('Not enough stock')}</span>}</td>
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
              {!sim.orders.length && <tr><td colSpan={8} className="os-empty">{t('The wave is empty: add orders or change the criteria.')}</td></tr>}
            </tbody>
          </table>
        </div>
        {sim.orders.length > shown && (
          <div className="os-row" style={{ justifyContent: 'center', padding: 8 }}>
            <OsButton kind="tertiary" color="brand" onClick={() => setShown((n) => n + PAGE)}>{t('Show {count} more', { count: Math.min(PAGE, sim.orders.length - shown) })}</OsButton>
          </div>
        )}
      </section>
    </div>
  );
};
