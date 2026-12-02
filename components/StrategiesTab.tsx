// Screen 1: wave orchestration strategies, with the number of orders each one would take now.
// Buttons: manual orchestration, new strategy; per strategy: prepare a wave, edit, duplicate, delete, reorder.
import React, { useMemo, useState } from 'react';
import type { OrderSummary, Schedule, StockLevel, Strategy, WaveCriteria } from '../types';
import { buildSelection, selectionTotals } from '../services/selection';
import { browserTimeZone, nextRun } from '../services/schedule';
import { OsAlert, OsBadge, OsButton, OsIcon, OsLoading, OsSegmentedControl, OsSwitch, OsTag } from './os';
import { dateTime, LOCALE, num, t } from '../services/i18n';

/** Day names in the interface locale (Monday first). 2024-01-01 is a Monday. */
const DAYS = [1, 2, 3, 4, 5, 6, 0].map((value, i) => ({ value, label: new Date(2024, 0, 1 + i).toLocaleDateString(LOCALE, { weekday: 'short' }) }));

function scheduleLabel(s: Schedule): string {
  const days = DAYS.filter((d) => s.days.includes(d.value)).map((d) => d.label).join(' ');
  return `${days} · ${[...s.times].sort().join(', ')}`;
}

/** Editor of the schedule of a strategy, shown under its row. */
const ScheduleEditor: React.FC<{ value?: Schedule; dynamic: boolean; onSave: (s: Schedule | undefined) => void; onCancel: () => void }> = ({ value, dynamic, onSave, onCancel }) => {
  const [s, setS] = useState<Schedule>(value ?? { enabled: true, days: [1, 2, 3, 4, 5], times: ['08:00'], timezone: browserTimeZone() });
  const [time, setTime] = useState('14:00');
  const addTime = () => time && !s.times.includes(time) && setS({ ...s, times: [...s.times, time].sort() });
  const next = nextRun({ ...s, enabled: true });
  return (
    <div className="os-col" style={{ gap: 12, padding: '8px 0' }}>
      <OsSwitch checked={s.enabled} onChange={(enabled) => setS({ ...s, enabled })} label={t('Automatic runs enabled')} />
      <p className="os-label-s t-secondary" style={{ margin: '0 0 0 40px' }}>
        {t('At each time, the wave is built with the criteria and the stock search of the strategy, then launched automatically, without review.')}
      </p>
      <div className="os-row" style={{ gap: 8 }}>
        <span className="os-label-m" style={{ width: 80 }}>{t('Days')}</span>
        <OsSegmentedControl options={DAYS} value={s.days} onToggle={(d) => setS({ ...s, days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] })} />
        <OsButton kind="tertiary" color="brand" onClick={() => setS({ ...s, days: [1, 2, 3, 4, 5] })}>{t('Weekdays')}</OsButton>
        <OsButton kind="tertiary" color="brand" onClick={() => setS({ ...s, days: [0, 1, 2, 3, 4, 5, 6] })}>{t('Every day')}</OsButton>
      </div>
      <div className="os-row" style={{ gap: 8 }}>
        <span className="os-label-m" style={{ width: 80 }}>{t('Times')}</span>
        {s.times.map((x) => <OsTag key={x} color="grey" onClose={() => setS({ ...s, times: s.times.filter((y) => y !== x) })}>{x}</OsTag>)}
        <input type="time" className="os-input" style={{ width: 120 }} aria-label={t('Time')} value={time} step={900} onChange={(e) => setTime(e.target.value)} />
        <OsButton kind="secondary" icon="add" onClick={addTime}>{t('Add')}</OsButton>
      </div>
      <span className="os-hint">
        {t('Time zone: {tz}. Runs are checked every 15 minutes.', { tz: s.timezone })}
        {next && s.enabled ? ' ' + t('Next run: {date}.', { date: dateTime(next) }) : ''}
      </span>
      {!dynamic && <OsAlert color="orange">{t('Automatic runs only work with the dynamic data source (OneStock API and database).')}</OsAlert>}
      <div className="os-row" style={{ justifyContent: 'flex-end' }}>
        {value && <OsButton kind="tertiary" color="red" icon="trash" onClick={() => onSave(undefined)}>{t('Remove the schedule')}</OsButton>}
        <OsButton kind="secondary" onClick={onCancel}>{t('Cancel')}</OsButton>
        <OsButton icon="save" disabled={s.enabled && (!s.days.length || !s.times.length)} onClick={() => onSave(s)}>{t('Save the schedule')}</OsButton>
      </div>
    </div>
  );
};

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
  stocks?: StockLevel[];
  mode: 'static' | 'dynamic';
  onSaveSchedule: (s: Strategy, schedule: Schedule | undefined) => void;
  onManual: () => void;
  onCreate: () => void;
  onPrepare: (s: Strategy) => void;
  onEdit: (s: Strategy) => void;
  onDuplicate: (s: Strategy) => void;
  onDelete: (s: Strategy) => void;
  onReorder: (ids: string[]) => void;
}> = ({ strategies, loading, orders, itemNames, stocks, mode, onSaveSchedule, onManual, onCreate, onPrepare, onEdit, onDuplicate, onDelete, onReorder }) => {
  const [armed, setArmed] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const counts = useMemo(() => {
    if (!orders) return null;
    const byId = new Map(orders.map((o) => [o.id, o]));
    return new Map(strategies.map((s) => [s.id, selectionTotals(buildSelection(orders, s.criteria, { itemNames, stocks }).selection, byId)]));
  }, [orders, strategies, itemNames, stocks]);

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
                <th>{t('Schedule')}</th>
                <th>{t('Last wave')}</th>
                <th className="r">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {strategies.map((s, index) => {
                const c = counts?.get(s.id);
                const next = nextRun(s.schedule);
                return (
                  <React.Fragment key={s.id}>
                  <tr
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
                      {s.schedule?.enabled ? (
                        <>
                          <OsBadge text={t('Automatic')} color="blue" icon="time" />
                          <div className="os-body-s">{scheduleLabel(s.schedule)}</div>
                          {next && <div className="os-body-s t-secondary">{t('Next: {date}', { date: dateTime(next) })}</div>}
                        </>
                      ) : s.schedule ? <span className="t-secondary">{t('Paused')}</span> : <span className="t-secondary">{t('Manual')}</span>}
                      {s.lastScheduledRun?.error && <div className="os-body-s" style={{ color: 'var(--text-error, #c62828)' }} title={s.lastScheduledRun.error}>{t('Last automatic run failed')}</div>}
                    </td>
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
                      <OsButton kind="tertiary" round icon="time" title={t('Schedule')} aria-label={t('Schedule')} onClick={() => setScheduling(scheduling === s.id ? null : s.id)} />
                      <OsButton kind="tertiary" round icon="edit" title={t('Edit')} aria-label={t('Edit')} onClick={() => onEdit(s)} />
                      <OsButton kind="tertiary" round icon="copy" title={t('Duplicate')} aria-label={t('Duplicate')} onClick={() => onDuplicate(s)} />
                      <OsButton kind="tertiary" color="red" round icon="trash" title={t('Delete')} aria-label={t('Delete')} onClick={() => onDelete(s)} />
                    </td>
                  </tr>
                  {scheduling === s.id && (
                    <tr className="detail">
                      <td />
                      <td colSpan={8}>
                        <ScheduleEditor value={s.schedule} dynamic={mode === 'dynamic'} onCancel={() => setScheduling(null)}
                          onSave={(sc) => { onSaveSchedule(s, sc); setScheduling(null); }} />
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
              {!strategies.length && (
                <tr><td colSpan={9} className="os-empty">{t('No strategy yet: create one, or run a manual orchestration.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
