// Screen 1: wave orchestration strategies, with the number of orders each one would take now.
// Buttons: manual orchestration, new strategy; per strategy: prepare a wave, edit, duplicate, delete, reorder.
import React, { useMemo, useState } from 'react';
import type { OrderSummary, Strategy, WaveCriteria } from '../types';
import { buildSelection, selectionTotals } from '../services/selection';
import { OsBadge, OsButton, OsIcon, OsLoading } from './os';
import { dateTime, num, t } from '../services/i18n';

/** Number of conditions of the criteria, for the list. */
function conditionCount(c: WaveCriteria): number {
  const count = (o: object) => Object.entries(o).reduce((n, [k, v]) => n + (v === undefined ? 0 : k === 'infoConditions' ? (v as unknown[]).length : 1), 0);
  return count(c.order) + (c.orGroups ?? []).reduce((n, g) => n + count(g), 0) + count(c.line);
}

export const StrategiesTab: React.FC<{
  strategies: Strategy[];
  loading: boolean;
  /** Loaded orders; null while loading or when they could not be loaded. */
  orders: OrderSummary[] | null;
  itemNames?: Record<string, string>;
  onManual: () => void;
  onCreate: () => void;
  onPrepare: (s: Strategy) => void;
  onEdit: (s: Strategy) => void;
  onDuplicate: (s: Strategy) => void;
  onDelete: (s: Strategy) => void;
  onReorder: (ids: string[]) => void;
}> = ({ strategies, loading, orders, itemNames, onManual, onCreate, onPrepare, onEdit, onDuplicate, onDelete, onReorder }) => {
  const [armed, setArmed] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const counts = useMemo(() => {
    if (!orders) return null;
    const byId = new Map(orders.map((o) => [o.id, o]));
    return new Map(strategies.map((s) => [s.id, selectionTotals(buildSelection(orders, s.criteria, itemNames).selection, byId)]));
  }, [orders, strategies, itemNames]);

  const move = (id: string, targetIndex: number) => {
    setDragId(null);
    setOverId(null);
    setArmed(null);
    const ids = strategies.map((s) => s.id).filter((x) => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, targetIndex)), 0, id);
    onReorder(ids);
  };

  return (
    <div className="os-card flush">
      <div className="os-card-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <h2 className="os-title-m" style={{ margin: 0 }}>{t('Orchestration strategies')}</h2>
          <p className="os-label-s t-secondary" style={{ margin: '4px 0 0' }}>
            {t('Each strategy selects and prioritises the orders of a wave. Prepare a wave to review the orders before launching it.')}
          </p>
        </div>
        <div className="os-row">
          <OsButton kind="secondary" icon="edit" onClick={onManual}>{t('Manual orchestration')}</OsButton>
          <OsButton icon="add" onClick={onCreate}>{t('New strategy')}</OsButton>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 16 }}><OsLoading text={t('Loading strategies')} /></div>
      ) : (
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th style={{ width: 40 }} aria-label={t('Move')} />
                <th>{t('Strategy')}</th>
                <th className="r">{t('Conditions')}</th>
                <th className="r" title={t('Orders the strategy would take now, within the wave size.')}>{t('Orders now')}</th>
                <th className="r">{t('Units now')}</th>
                <th>{t('Status')}</th>
                <th>{t('Last wave')}</th>
                <th className="r">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {strategies.map((s, index) => {
                const c = counts?.get(s.id);
                return (
                  <tr key={s.id}
                    className={[dragId === s.id ? 'dragging' : '', overId === s.id && dragId !== s.id ? 'drop-target' : ''].join(' ')}
                    draggable={armed === s.id}
                    onDragStart={(e) => { setDragId(s.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); }}
                    onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverId(s.id); } }}
                    onDrop={(e) => { e.preventDefault(); if (dragId && dragId !== s.id) move(dragId, index); else { setDragId(null); setOverId(null); } }}
                    onDragEnd={() => { setDragId(null); setOverId(null); setArmed(null); }}
                  >
                    <td>
                      <span className="drag-handle" role="button" tabIndex={0} title={t('Drag to reorder (or Alt + arrows)')} aria-label={t('Move')}
                        onMouseDown={() => setArmed(s.id)} onMouseUp={() => setArmed(null)}
                        onKeyDown={(e) => {
                          if (!e.altKey) return;
                          if (e.key === 'ArrowUp' && index > 0) { e.preventDefault(); move(s.id, index - 1); }
                          if (e.key === 'ArrowDown' && index < strategies.length - 1) { e.preventDefault(); move(s.id, index + 1); }
                        }}>
                        <OsIcon icon="drag" size="s" />
                      </span>
                    </td>
                    <td>
                      <button type="button" className="os-btn tertiary brand" style={{ padding: 0, minHeight: 0 }} onClick={() => onEdit(s)}>{s.name}</button>
                      {s.description && <div className="os-body-s t-secondary">{s.description}</div>}
                    </td>
                    <td className="r">{conditionCount(s.criteria)}</td>
                    <td className="r">{c ? num(c.orders) : '—'}</td>
                    <td className="r">{c ? num(c.units) : '—'}</td>
                    <td>{s.status === 'Active' ? <OsBadge text={t('Active')} color="green" /> : <OsBadge text={t('Draft')} color="grey" />}</td>
                    <td>
                      {s.lastExecuted ? (
                        <>
                          <div>{dateTime(new Date(s.lastExecuted))}</div>
                          {s.lastWave && <div className="os-body-s t-secondary">{t('{orders} orders · {units} units', { orders: s.lastWave.orders, units: s.lastWave.units })}</div>}
                        </>
                      ) : '—'}
                    </td>
                    <td className="r" style={{ whiteSpace: 'nowrap' }}>
                      <OsButton kind="tertiary" color="brand" icon="play" disabled={!orders} onClick={() => onPrepare(s)}>{t('Prepare wave')}</OsButton>
                      <OsButton kind="tertiary" round icon="edit" title={t('Edit')} aria-label={t('Edit')} onClick={() => onEdit(s)} />
                      <OsButton kind="tertiary" round icon="copy" title={t('Duplicate')} aria-label={t('Duplicate')} onClick={() => onDuplicate(s)} />
                      <OsButton kind="tertiary" color="red" round icon="trash" title={t('Delete')} aria-label={t('Delete')} onClick={() => onDelete(s)} />
                    </td>
                  </tr>
                );
              })}
              {!strategies.length && (
                <tr><td colSpan={8} className="os-empty">{t('No strategy yet: create one, or run a manual orchestration.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
