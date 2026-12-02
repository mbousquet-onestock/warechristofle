// Stock points of a strategy, used by the simulation once the orders are selected, and by the launch (each line is
// assigned to a stock point): stock points entered with the way to sort them, or an OMS orchestration ruleset.
import React, { useMemo, useState } from 'react';
import type { Endpoint, Ruleset, StockCriteria } from '../types';
import { buildPlan, normalizeStock } from '../services/rulesets';
import { OsAlert, OsBadge, OsButton, OsCheckbox, OsField, OsFloating, OsIcon, OsTag } from './os';
import { t } from '../services/i18n';

const DEFAULT: StockCriteria = { source: 'manual', endpoints: [], sort: 'priority', rule: 'complete', uncovered: 'exclude' };

const Choice: React.FC<{ on: boolean; title: string; text: string; onClick: () => void }> = ({ on, title, text, onClick }) => (
  <button type="button" role="radio" aria-checked={on} className={`os-choice${on ? ' on' : ''}`} onClick={onClick}>
    <span className="act"><OsIcon icon={on ? 'radio-button-checked' : 'radio-button-unchecked'} /></span>
    <span>
      <span className={`os-label-l${on ? ' t-brand' : ''}`} style={{ display: 'block' }}>{title}</span>
      <span className="os-label-s t-secondary">{text}</span>
    </span>
  </button>
);

const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 };

export const StockSection: React.FC<{
  value?: StockCriteria;
  onChange: (v: StockCriteria | undefined) => void;
  endpoints: Endpoint[];
  rulesets: Ruleset[];
  rulesetsError?: string | null;
  stockError?: string | null;
}> = ({ value: raw, onChange, endpoints, rulesets, rulesetsError, stockError }) => {
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const value = raw ? normalizeStock(raw) : undefined;
  const plan = useMemo(() => (value ? buildPlan(value, endpoints, rulesets) : null), [value, endpoints, rulesets]);
  const name = (id: string) => endpoints.find((e) => e.id === id)?.name ?? id;

  if (!value)
    return (
      <div className="os-col" style={{ gap: 8, alignItems: 'flex-start' }}>
        <span className="os-label-s t-secondary">{t('No stock points: the simulation keeps the stock point already set on each line in OneStock.')}</span>
        <OsButton kind="secondary" icon="add" onClick={() => onChange({ ...DEFAULT })}>{t('Choose the stock points')}</OsButton>
      </div>
    );

  const set = (p: Partial<StockCriteria>) => onChange({ ...value, ...p });
  const move = (i: number, d: -1 | 1) => {
    const next = [...value.endpoints];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set({ endpoints: next });
  };
  const q = query.trim().toLowerCase();
  const shown = endpoints.filter((e) => !q || e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q));
  const ruleset = rulesets.find((r) => r.id === value.rulesetId);

  return (
    <div className="os-col" style={{ gap: 12 }}>
      <div style={grid} role="radiogroup" aria-label={t('Stock points')}>
        <Choice on={value.source === 'manual'} title={t('Stock points entered')} text={t('The stock points listed below, sorted as chosen.')}
          onClick={() => set({ source: 'manual' })} />
        <Choice on={value.source === 'ruleset'} title={t('OMS orchestration rules')} text={t('A ruleset already defined in OneStock: its rules are tried in turn.')}
          onClick={() => set({ source: 'ruleset' })} />
      </div>

      {value.source === 'manual' ? (
        <>
          <OsField label={t('Stock points in priority order')}>
            <div className="os-row" style={{ gap: 6 }}>
              {value.endpoints.map((id, i) => (
                <OsTag key={id} color="grey" onClose={() => set({ endpoints: value.endpoints.filter((x) => x !== id) })}>
                  <span className="muted">P{i + 1} </span>
                  {name(id)}{' '}
                  <button type="button" className="os-tag-btn" aria-label={t('Move up')} title={t('Move up')} disabled={i === 0} onClick={() => move(i, -1)}>
                    <OsIcon icon="chevron-left" size="s" />
                  </button>
                  <button type="button" className="os-tag-btn" aria-label={t('Move down')} title={t('Move down')} disabled={i === value.endpoints.length - 1} onClick={() => move(i, 1)}>
                    <OsIcon icon="chevron-right" size="s" />
                  </button>
                </OsTag>
              ))}
              <div style={{ position: 'relative' }}>
                <OsButton kind="secondary" icon="add" onClick={() => setPicking((v) => !v)}>{t('Add stock points')}</OsButton>
                {picking && (
                  <OsFloating onClose={() => setPicking(false)} style={{ width: 320 }}>
                    <div style={{ padding: 8 }}>
                      <input className="os-input" autoFocus placeholder={t('Search')} aria-label={t('Search')} value={query} onChange={(e) => setQuery(e.target.value)} />
                    </div>
                    <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                      {!shown.length && <div className="os-opt t-secondary">{t('No stock point found')}</div>}
                      {shown.slice(0, 200).map((e) => (
                        <div key={e.id}>
                          <OsCheckbox checked={value.endpoints.includes(e.id)}
                            onChange={() => set({ endpoints: value.endpoints.includes(e.id) ? value.endpoints.filter((x) => x !== e.id) : [...value.endpoints, e.id] })}
                            label={<span style={{ display: 'flex', flexDirection: 'column' }}><span className="os-label-s">{e.name}</span>{e.name !== e.id && <span className="os-body-s t-secondary">{e.id}</span>}</span>} />
                        </div>
                      ))}
                    </div>
                  </OsFloating>
                )}
              </div>
            </div>
          </OsField>
          <OsField label={t('Order of the stock points for each order')}>
            <div className="os-seg" role="group">
              <button type="button" className={value.sort !== 'stock' ? 'on' : ''} onClick={() => set({ sort: 'priority' })}>{t('Order of the list (P1 first)')}</button>
              <button type="button" className={value.sort === 'stock' ? 'on' : ''} onClick={() => set({ sort: 'stock' })}>{t('Most stock first')}</button>
            </div>
          </OsField>
          <OsField label={t('Split')}>
            <div className="os-seg" role="group">
              <button type="button" className={value.rule === 'complete' ? 'on' : ''} onClick={() => set({ rule: 'complete', maxSplits: undefined })}>{t('Complete order on one stock point')}</button>
              <button type="button" className={value.rule === 'split' ? 'on' : ''} onClick={() => set({ rule: 'split' })}>{t('Split allowed')}</button>
            </div>
          </OsField>
          {value.rule === 'split' && (
            <OsField label={t('Maximum stock points per order')} htmlFor="st-max-split" hint={t('Empty: no limit')}>
              <input id="st-max-split" className="os-input num" style={{ width: 120 }} type="number" min={2} value={value.maxSplits ?? ''}
                onChange={(e) => set({ maxSplits: e.target.value.trim() === '' ? undefined : Math.max(2, Math.round(Number(e.target.value) || 2)) })} />
            </OsField>
          )}
        </>
      ) : (
        <>
          <OsField label={t('Orchestration ruleset')} htmlFor="st-ruleset">
            <select id="st-ruleset" className="os-input" value={value.rulesetId ?? ''}
              onChange={(e) => set({ rulesetId: e.target.value || undefined, rulesetName: rulesets.find((r) => r.id === e.target.value)?.name })}>
              <option value="">{t('Choose a ruleset')}</option>
              {rulesets.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              {value.rulesetId && !ruleset && <option value={value.rulesetId}>{value.rulesetName ?? value.rulesetId}</option>}
            </select>
          </OsField>
          {rulesetsError && <OsAlert color="red">{t('The orchestration rulesets could not be read: {error}', { error: rulesetsError })}</OsAlert>}
          {ruleset && plan && (
            <div className="os-col" style={{ gap: 6 }}>
              <span className="os-label-m">{t('Rules as applied by the simulation')}</span>
              {plan.steps.map((s, i) => (
                <div key={i} className="os-col" style={{ gap: 2, borderLeft: '3px solid var(--border-primary)', paddingLeft: 8 }}>
                  <span className="os-label-s"><OsBadge text={t('Rule {n}', { n: i + 1 })} color="neutral" /> {s.name !== `#${i + 1}` ? s.name : ''}</span>
                  <span className="os-body-s">
                    {s.endpoints.length
                      ? t('{count} stock point(s): {names}', { count: s.endpoints.length, names: s.endpoints.slice(0, 6).map(name).join(', ') + (s.endpoints.length > 6 ? '…' : '') })
                      : t('No stock point')}
                  </span>
                  <span className="os-body-s t-secondary">
                    {(s.sort === 'stock' ? t('Most stock first') : t('Order of the list')) + ' · ' +
                      (s.maxSplits === 1 ? t('complete order on one stock point') : s.maxSplits ? t('at most {n} stock points per order', { n: s.maxSplits }) : t('split allowed'))}
                  </span>
                  {s.notes.map((n, k) => <span key={k} className="os-body-s" style={{ color: 'var(--orange-700, #b35c00)' }}>{t(n.text, n.vars)}</span>)}
                </div>
              ))}
              <div>
                <OsButton kind="tertiary" color="brand" icon={showRaw ? 'chevron-down' : 'chevron-right'} onClick={() => setShowRaw((v) => !v)}>{t('Rules as read in the OMS')}</OsButton>
              </div>
              {showRaw && <pre className="os-body-s" style={{ maxHeight: 240, overflow: 'auto', background: 'var(--surface-page-background, #f6f6f6)', padding: 8, margin: 0 }}>{JSON.stringify(ruleset.rules, null, 2)}</pre>}
            </div>
          )}
        </>
      )}

      {plan?.error && <OsAlert color="orange">{t(plan.error.text, plan.error.vars)}</OsAlert>}

      <OsField label={t('Order that cannot be fully served')}>
        <div className="os-seg" role="group">
          <button type="button" className={value.uncovered === 'exclude' ? 'on' : ''} onClick={() => set({ uncovered: 'exclude' })}>{t('Leave out of the wave')}</button>
          <button type="button" className={value.uncovered === 'partial' ? 'on' : ''} onClick={() => set({ uncovered: 'partial' })}>{t('Keep the lines in stock')}</button>
        </div>
      </OsField>
      <OsField label={t('Safety stock (units per item)')} htmlFor="st-safety" hint={t('Units kept at each stock point, not given to the wave.')}>
        <input id="st-safety" className="os-input num" style={{ width: 120 }} type="number" min={0} value={value.safetyStock ?? ''}
          onChange={(e) => set({ safetyStock: e.target.value.trim() === '' ? undefined : Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
      </OsField>
      <p className="os-label-s t-secondary" style={{ margin: 0 }}>
        {t('Applied in the simulation, once the orders are selected: orders are served in priority order and each order served uses the stock. At launch, each line is assigned to its stock point.')}
      </p>
      {stockError && <OsAlert color="red">{t('The stocks could not be read: {error}', { error: stockError })}</OsAlert>}
      <div>
        <OsButton kind="tertiary" color="red" icon="trash" onClick={() => onChange(undefined)}>{t('Remove the stock points')}</OsButton>
      </div>
    </div>
  );
};
