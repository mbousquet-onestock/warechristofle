// Stock search of a strategy: one or several stock points, their priority, the orchestration rule, what to do with
// orders that cannot be fully served, and a safety stock.
import React, { useState } from 'react';
import type { StockCriteria } from '../types';
import { OsAlert, OsButton, OsCheckbox, OsField, OsFloating, OsIcon, OsTag } from './os';
import { t } from '../services/i18n';

const DEFAULT: StockCriteria = { mode: 'single', endpoints: [], rule: 'complete', uncovered: 'exclude' };

const Choice: React.FC<{ on: boolean; title: string; text: string; onClick: () => void }> = ({ on, title, text, onClick }) => (
  <button type="button" role="radio" aria-checked={on} className={`os-choice${on ? ' on' : ''}`} onClick={onClick}>
    <span className="act"><OsIcon icon={on ? 'radio-button-checked' : 'radio-button-unchecked'} /></span>
    <span>
      <span className={`os-label-l${on ? ' t-brand' : ''}`} style={{ display: 'block' }}>{title}</span>
      <span className="os-label-s t-secondary">{text}</span>
    </span>
  </button>
);

const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 };

export const StockSection: React.FC<{
  value?: StockCriteria;
  onChange: (v: StockCriteria | undefined) => void;
  endpoints: { id: string; name: string }[];
  /** Error while reading the stocks, shown under the section. */
  stockError?: string | null;
}> = ({ value, onChange, endpoints, stockError }) => {
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const name = (id: string) => endpoints.find((e) => e.id === id)?.name ?? id;

  if (!value)
    return (
      <div className="os-row">
        <span className="os-label-s t-secondary">{t('No stock search: the orders are taken without checking the stock.')}</span>
        <OsButton kind="secondary" icon="add" onClick={() => onChange({ ...DEFAULT })}>{t('Add a stock search')}</OsButton>
      </div>
    );

  const set = (p: Partial<StockCriteria>) => onChange({ ...value, ...p });
  const eps = value.mode === 'single' ? value.endpoints.slice(0, 1) : value.endpoints;
  const move = (i: number, d: -1 | 1) => {
    const next = [...value.endpoints];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ endpoints: next });
  };
  const toggle = (id: string) => {
    if (value.mode === 'single') {
      set({ endpoints: [id] });
      setPicking(false);
    } else set({ endpoints: value.endpoints.includes(id) ? value.endpoints.filter((x) => x !== id) : [...value.endpoints, id] });
  };
  const q = query.trim().toLowerCase();
  const shown = endpoints.filter((e) => !q || e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q));

  return (
    <div className="os-col" style={{ gap: 12 }}>
      <div style={grid} role="radiogroup" aria-label={t('Stock points')}>
        <Choice on={value.mode === 'single'} title={t('One stock point')} text={t('The whole wave is prepared by a single stock point.')}
          onClick={() => set({ mode: 'single', endpoints: value.endpoints.slice(0, 1) })} />
        <Choice on={value.mode === 'multiple'} title={t('Several stock points')} text={t('The stock points are searched in priority order, with an orchestration rule.')}
          onClick={() => set({ mode: 'multiple' })} />
      </div>

      <OsField label={value.mode === 'single' ? t('Stock point') : t('Stock points in priority order')}>
        <div className="os-row" style={{ gap: 6 }}>
          {eps.map((id, i) => (
            <OsTag key={id} color="grey" onClose={() => set({ endpoints: value.endpoints.filter((x) => x !== id) })}>
              {value.mode === 'multiple' && <span className="muted">P{i + 1} </span>}
              {name(id)}
              {value.mode === 'multiple' && (
                <>
                  {' '}
                  <button type="button" className="os-tag-btn" aria-label={t('Move up')} title={t('Move up')} disabled={i === 0} onClick={() => move(i, -1)}>
                    <OsIcon icon="chevron-left" size="s" />
                  </button>
                  <button type="button" className="os-tag-btn" aria-label={t('Move down')} title={t('Move down')} disabled={i === eps.length - 1} onClick={() => move(i, 1)}>
                    <OsIcon icon="chevron-right" size="s" />
                  </button>
                </>
              )}
            </OsTag>
          ))}
          <div style={{ position: 'relative' }}>
            <OsButton kind="secondary" icon={value.mode === 'single' && eps.length ? 'edit' : 'add'} onClick={() => setPicking((v) => !v)}>
              {value.mode === 'single' ? (eps.length ? t('Change') : t('Choose a stock point')) : t('Add stock points')}
            </OsButton>
            {picking && (
              <OsFloating onClose={() => setPicking(false)} style={{ width: 320 }}>
                <div style={{ padding: 8 }}>
                  <input className="os-input" autoFocus placeholder={t('Search')} aria-label={t('Search')} value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
                <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                  {!shown.length && <div className="os-opt t-secondary">{t('No stock point found')}</div>}
                  {shown.slice(0, 200).map((e) => (
                    <div key={e.id}>
                      <OsCheckbox checked={value.endpoints.includes(e.id) && (value.mode === 'multiple' || value.endpoints[0] === e.id)} onChange={() => toggle(e.id)}
                        label={<span style={{ display: 'flex', flexDirection: 'column' }}><span className="os-label-s">{e.name}</span>{e.name !== e.id && <span className="os-body-s t-secondary">{e.id}</span>}</span>} />
                    </div>
                  ))}
                </div>
              </OsFloating>
            )}
          </div>
        </div>
      </OsField>
      {!eps.length && <OsAlert color="orange">{t('Choose at least one stock point: without it, no order can be served.')}</OsAlert>}

      {value.mode === 'multiple' && (
        <OsField label={t('Orchestration rule')}>
          <div style={grid} role="radiogroup" aria-label={t('Orchestration rule')}>
            <Choice on={value.rule === 'complete'} title={t('Complete order on one stock point')}
              text={t('Each order goes to the first stock point, by priority, that has all its lines. Orders are never split.')}
              onClick={() => set({ rule: 'complete', maxSplits: undefined })} />
            <Choice on={value.rule === 'split'} title={t('Split allowed, line by line')}
              text={t('An order goes to a single stock point when one has all its lines; otherwise each line goes to the first stock point, by priority, that has it.')}
              onClick={() => set({ rule: 'split' })} />
          </div>
        </OsField>
      )}

      <div className="os-row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <OsField label={t('Order that cannot be fully served')}>
          <div className="os-seg" role="group">
            <button type="button" className={value.uncovered === 'exclude' ? 'on' : ''} onClick={() => set({ uncovered: 'exclude' })}>{t('Leave out of the wave')}</button>
            <button type="button" className={value.uncovered === 'partial' ? 'on' : ''} onClick={() => set({ uncovered: 'partial' })}>{t('Keep the lines in stock')}</button>
          </div>
        </OsField>
        {value.mode === 'multiple' && value.rule === 'split' && (
          <OsField label={t('Maximum stock points per order')} htmlFor="st-max-split" hint={t('Empty: no limit')}>
            <input id="st-max-split" className="os-input num" style={{ width: 120 }} type="number" min={1} value={value.maxSplits ?? ''}
              onChange={(e) => set({ maxSplits: e.target.value.trim() === '' ? undefined : Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
          </OsField>
        )}
        <OsField label={t('Safety stock (units per item)')} htmlFor="st-safety" hint={t('Units kept at each stock point, not given to the wave.')}>
          <input id="st-safety" className="os-input num" style={{ width: 120 }} type="number" min={0} value={value.safetyStock ?? ''}
            onChange={(e) => set({ safetyStock: e.target.value.trim() === '' ? undefined : Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
        </OsField>
      </div>
      <p className="os-label-s t-secondary" style={{ margin: 0 }}>
        {t('Orders are served in priority order: each order served uses the stock, so the first orders are served first.')}
      </p>
      {stockError && <OsAlert color="red">{t('The stocks could not be read: {error}', { error: stockError })}</OsAlert>}
      <div>
        <OsButton kind="tertiary" color="red" icon="trash" onClick={() => onChange(undefined)}>{t('Remove the stock search')}</OsButton>
      </div>
    </div>
  );
};
