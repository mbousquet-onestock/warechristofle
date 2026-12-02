// Waves launched: strategy, orders in priority order, and the result of the order line status change.
import React, { useEffect, useState } from 'react';
import type { Wave } from '../types';
import type { DataSource } from '../services/dataSource';
import { OsAlert, OsBadge, OsButton, OsIcon, OsLoading } from './os';
import { dateTime, num, t } from '../services/i18n';

export const WavesTab: React.FC<{ source: DataSource; notice: string | null; endpoints?: { id: string; name: string }[] }> = ({ source, notice, endpoints = [] }) => {
  const epName = (id?: string) => (id ? endpoints.find((e) => e.id === id)?.name ?? id : '—');
  const [waves, setWaves] = useState<Wave[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = () => {
    setWaves(null);
    source.listWaves().then(setWaves, (e: Error) => { setError(e.message); setWaves([]); });
  };
  useEffect(load, [source]);

  return (
    <div className="os-col">
      {notice && <OsAlert color="green">{notice}</OsAlert>}
      {error && <OsAlert color="red">{t('The waves could not be loaded: {error}', { error })}</OsAlert>}
      <div className="os-card flush">
        <div className="os-card-head" style={{ justifyContent: 'space-between' }}>
          <h2 className="os-title-m" style={{ margin: 0 }}>{t('Waves launched')}</h2>
          <OsButton kind="secondary" icon="refresh" onClick={load}>{t('Refresh')}</OsButton>
        </div>
        {!waves ? (
          <div style={{ padding: 16 }}><OsLoading text={t('Loading waves')} /></div>
        ) : (
          <div className="os-table-wrap">
            <table className="os-table">
              <thead>
                <tr>
                  <th>{t('Wave')}</th>
                  <th>{t('Date')}</th>
                  <th>{t('Strategy')}</th>
                  <th className="r">{t('Orders')}</th>
                  <th className="r">{t('Lines')}</th>
                  <th className="r">{t('Units')}</th>
                  <th>{t('Status change')}</th>
                </tr>
              </thead>
              <tbody>
                {waves.map((w) => {
                  const lines = w.orders.flatMap((o) => o.lines);
                  const isOpen = open === w.id;
                  const failed = new Map((w.statusUpdate?.failed ?? []).map((f) => [f.lineId, f.error]));
                  return (
                    <React.Fragment key={w.id}>
                      <tr>
                        <td>
                          <button type="button" className="os-btn tertiary brand" style={{ padding: '2px 4px', minHeight: 0 }} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : w.id)}>
                            <OsIcon icon={isOpen ? 'chevron-down' : 'chevron-right'} size="s" />
                            {w.id}
                          </button>
                        </td>
                        <td>{dateTime(new Date(w.createdAt))}</td>
                        <td>{w.manual ? <OsBadge text={t('Manual')} color="purple" /> : <>{w.strategyName}{w.scheduled && <> <OsBadge text={t('Automatic')} color="blue" icon="time" /></>}</>}</td>
                        <td className="r">{num(w.orders.length)}</td>
                        <td className="r">{num(lines.length)}</td>
                        <td className="r">{num(lines.reduce((n, l) => n + l.quantity, 0))}</td>
                        <td>
                          {w.statusUpdate ? (
                            w.statusUpdate.failed.length ? (
                              <OsBadge text={t('{failed} failed of {total} → {status}', { failed: w.statusUpdate.failed.length, total: lines.length, status: w.statusUpdate.target })} color="red" />
                            ) : (
                              <OsBadge text={t('All lines → {status}', { status: w.statusUpdate.target })} color="green" icon="check" />
                            )
                          ) : (
                            <span className="t-secondary">{t('No change')}</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="detail">
                          <td colSpan={7}>
                            <table className="os-table">
                              <thead>
                                <tr>
                                  <th className="r" style={{ width: 70 }}>{t('Priority')}</th>
                                  <th>{t('Order')}</th>
                                  <th>{t('Item code')}</th>
                                  <th>{t('Item title')}</th>
                                  <th className="r">{t('Quantity')}</th>
                                  <th>{t('Stock point')}</th>
                                  <th>{t('Result')}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {w.orders.flatMap((o) =>
                                  o.lines.map((l, k) => (
                                    <tr key={l.id}>
                                      <td className="r">{k === 0 ? o.priority : ''}</td>
                                      <td>{k === 0 ? o.orderId : ''}</td>
                                      <td className="os-label-m" title={t('Line {id}', { id: l.id })}>{l.sku}</td>
                                      <td>{l.name ?? <span className="t-secondary">—</span>}</td>
                                      <td className="r">{l.quantity}</td>
                                      <td>{epName(l.endpointId)}</td>
                                      <td>{failed.has(l.id) ? <span style={{ color: 'var(--text-error, #c62828)' }}>{failed.get(l.id)}</span> : w.statusUpdate ? t('OK') : '—'}</td>
                                    </tr>
                                  )),
                                )}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {!waves.length && <tr><td colSpan={7} className="os-empty">{t('No wave launched yet.')}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
