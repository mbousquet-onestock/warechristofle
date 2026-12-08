// Example screen: order lines of the configured statuses, with item code and title. Replace it with your screens.
import React, { useEffect, useState } from 'react';
import type { OrderLine } from '../types';
import type { HostContext } from '../services/context';
import { site } from '../services/site';
import { OsAlert, OsButton, OsLoading } from './os';
import { dateTime, num, t } from '../services/i18n';

const fmt = (d: OrderLine['date']) => {
  if (d === null || d === undefined || d === '') return '—';
  const ms = typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d);
  return isNaN(ms) ? '—' : dateTime(new Date(ms));
};

export const OrdersTab: React.FC<{ context: HostContext; version: number }> = ({ context, version }) => {
  const [data, setData] = useState<{ lines: OrderLine[]; truncated: boolean; itemNames: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    site(context).orders().then((d) => alive && setData(d), (e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [context, version, reload]);

  if (error)
    return (
      <OsAlert color="red">
        {t('Orders could not be loaded: {error}', { error })} {t('Check the environment connection and the order line statuses in the settings.')}
      </OsAlert>
    );
  if (!data) return <OsLoading text={t('Loading orders')} />;
  return (
    <div className="os-card flush">
      <div className="os-card-head" style={{ justifyContent: 'space-between' }}>
        <h2 className="os-title-m" style={{ margin: 0 }}>{t('{count} order line(s)', { count: num(data.lines.length) })}</h2>
        <OsButton kind="secondary" icon="refresh" onClick={() => setReload((n) => n + 1)}>{t('Refresh')}</OsButton>
      </div>
      {data.truncated && <div style={{ padding: '0 16px 8px' }}><OsAlert color="orange">{t('Only the first 2,000 orders were loaded.')}</OsAlert></div>}
      <div className="os-table-wrap">
        <table className="os-table">
          <thead>
            <tr>
              <th>{t('Order')}</th>
              <th>{t('Date')}</th>
              <th>{t('Item code')}</th>
              <th>{t('Item title')}</th>
              <th className="r">{t('Quantity')}</th>
              <th>{t('Status')}</th>
              <th>{t('Stock point')}</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.slice(0, 200).map((l) => (
              <tr key={l.id}>
                <td className="os-label-m">{l.orderId}</td>
                <td>{fmt(l.date)}</td>
                <td>{l.sku}</td>
                <td>{data.itemNames[l.sku] ?? <span className="t-secondary">—</span>}</td>
                <td className="r">{l.quantity}</td>
                <td>{l.status}</td>
                <td>{l.endpointId ?? '—'}</td>
              </tr>
            ))}
            {!data.lines.length && <tr><td colSpan={7} className="os-empty">{t('No order line in the configured statuses.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
};
