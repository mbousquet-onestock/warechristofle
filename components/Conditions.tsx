// Condition tags of a group, laid out like the OneStock rule editor: "Field in values" AND "Field contains …" …
// Each tag opens an editor; conditions can be removed and added back. Used for the order conditions (and their
// OR groups) and the order line conditions of a strategy.
import React, { useState } from 'react';
import type { InfoCondition, InfoSource, OrderDateFilter, Range, TextRange } from '../types';
import { OsButton, OsCheckbox, OsFloating, OsTag } from './os';
import { date as fmtDate, t } from '../services/i18n';
import { InfoConditionEditor, infoConditionLabel, newInfoCondition } from './InfoConditionEditor';

export type ConditionDef =
  | { key: string; label: string; kind: 'list'; options: { id: string; name: string }[]; empty: string }
  | { key: string; label: string; kind: 'text'; placeholder: string }
  | { key: string; label: string; kind: 'range'; unit: string }
  | { key: string; label: string; kind: 'textRange'; values: string[]; hint?: string }
  | { key: string; label: string; kind: 'date' };

/* ---------- editors ---------- */

const TextEditor: React.FC<{ id: string; value: string; placeholder: string; onChange: (v: string) => void; onDone: () => void }> = ({ id, value, placeholder, onChange, onDone }) => (
  <div className="os-col" style={{ gap: 4, padding: 8 }}>
    <input id={id} className="os-input" autoFocus value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onDone()} />
    <span className="os-hint">{t('Contains one of the values; separate several values with commas.')}</span>
  </div>
);

const RangeEditor: React.FC<{ id: string; value: Range; onChange: (v: Range) => void }> = ({ id, value, onChange }) => {
  const num = (s: string) => (s.trim() === '' ? undefined : Math.max(0, Math.round(Number(s) || 0)));
  return (
    <div className="os-row" style={{ flexWrap: 'nowrap', padding: 8 }}>
      <label className="os-label-s" htmlFor={`${id}-min`}>{t('From')}</label>
      <input id={`${id}-min`} className="os-input num" style={{ width: 80 }} type="number" min={0} autoFocus value={value.min ?? ''} onChange={(e) => onChange({ ...value, min: num(e.target.value) })} />
      <label className="os-label-s" htmlFor={`${id}-max`}>{t('to')}</label>
      <input id={`${id}-max`} className="os-input num" style={{ width: 80 }} type="number" min={0} value={value.max ?? ''} onChange={(e) => onChange({ ...value, max: num(e.target.value) })} />
    </div>
  );
};

/** Editor of an alphabetical interval (e.g. reservation rank), or filled in / empty. */
const TextRangeEditor: React.FC<{ id: string; value: TextRange; values: string[]; hint?: string; onChange: (v: TextRange) => void }> = ({ id, value, values, hint, onChange }) => {
  const mode = value.presence ?? 'range';
  const txt = (s: string) => (s.trim() === '' ? undefined : s.trim());
  return (
    <div className="os-col" style={{ gap: 8, padding: 8 }}>
      <div className="os-seg" role="group">
        <button type="button" className={mode === 'range' ? 'on' : ''} onClick={() => onChange({ min: value.min, max: value.max })}>{t('Between')}</button>
        <button type="button" className={mode === 'filled' ? 'on' : ''} onClick={() => onChange({ presence: 'filled' })}>{t('is filled in')}</button>
        <button type="button" className={mode === 'empty' ? 'on' : ''} onClick={() => onChange({ presence: 'empty' })}>{t('is empty')}</button>
      </div>
      {mode === 'range' && (
        <div className="os-row" style={{ flexWrap: 'nowrap' }}>
          <label className="os-label-s" htmlFor={`${id}-min`}>{t('From')}</label>
          <input id={`${id}-min`} className="os-input" style={{ width: 130 }} autoFocus list={`${id}-values`} value={value.min ?? ''} onChange={(e) => onChange({ ...value, min: txt(e.target.value) })} />
          <label className="os-label-s" htmlFor={`${id}-max`}>{t('to')}</label>
          <input id={`${id}-max`} className="os-input" style={{ width: 130 }} list={`${id}-values`} value={value.max ?? ''} onChange={(e) => onChange({ ...value, max: txt(e.target.value) })} />
          <datalist id={`${id}-values`}>{values.slice(0, 200).map((v) => <option key={v} value={v} />)}</datalist>
        </div>
      )}
      {hint && <span className="os-hint">{hint}</span>}
    </div>
  );
};

function textRangeLabel(r: TextRange): string {
  if (r.presence === 'filled') return t('is filled in');
  if (r.presence === 'empty') return t('is empty');
  if (r.min !== undefined && r.max !== undefined) return `${r.min} → ${r.max}`;
  if (r.min !== undefined) return t('from {value}', { value: r.min });
  if (r.max !== undefined) return t('up to {value}', { value: r.max });
  return t('(to fill in)');
}

export function rangeLabel(r: Range, unit: string): string {
  if (r.min !== undefined && r.max !== undefined) return r.min === r.max ? `${r.min} ${unit}` : `${r.min} – ${r.max} ${unit}`;
  if (r.min !== undefined) return t('at least {n} {unit}', { n: r.min, unit });
  if (r.max !== undefined) return t('at most {n} {unit}', { n: r.max, unit });
  return t('(to fill in)');
}

/** Quick choices for the order creation date: [label, from D-n, to D-n]. */
const DATE_PRESETS: [string, number, number][] = [
  ['Today', 0, 0],
  ['Yesterday', 1, 1],
  ['Last 7 days', 6, 0],
  ['D-7 to D-1', 7, 1],
  ['D-30 to D-1', 30, 1],
];

const dayLabel = (n: number) => (n === 0 ? t('Today') : t('D-{n}', { n }));
const isoLabel = (iso: string) => fmtDate(new Date(`${iso}T00:00:00`));

/** Text of an order date condition, e.g. "D-7 → D-1" or "01/11/2026 → 15/11/2026". */
export function orderDateLabel(f: OrderDateFilter): string {
  if (f.mode === 'relative') {
    const a = Math.max(f.fromDays, f.toDays);
    const b = Math.min(f.fromDays, f.toDays);
    return a === b ? dayLabel(a) : `${dayLabel(a)} → ${dayLabel(b)}`;
  }
  if (f.from && f.to) return `${isoLabel(f.from)} → ${isoLabel(f.to)}`;
  if (f.from) return t('from {date}', { date: isoLabel(f.from) });
  if (f.to) return t('until {date}', { date: isoLabel(f.to) });
  return t('Any date');
}

const DateEditor: React.FC<{ prefix: string; value: OrderDateFilter; onChange: (v: OrderDateFilter) => void }> = ({ prefix, value, onChange }) => {
  const num = (s: string) => Math.max(0, Math.min(365, Math.round(Number(s) || 0)));
  return (
    <div className="os-col" style={{ gap: 8, padding: 8 }}>
      <div className="os-seg" role="group" aria-label={t('Creation date')}>
        <button type="button" className={value.mode === 'relative' ? 'on' : ''} aria-pressed={value.mode === 'relative'}
          onClick={() => onChange({ mode: 'relative', fromDays: 7, toDays: 1 })}>{t('Relative to the run day')}</button>
        <button type="button" className={value.mode === 'absolute' ? 'on' : ''} aria-pressed={value.mode === 'absolute'}
          onClick={() => onChange({ mode: 'absolute' })}>{t('Fixed dates')}</button>
      </div>
      {value.mode === 'relative' ? (
        <>
          <div className="os-row" style={{ gap: 4 }}>
            {DATE_PRESETS.map(([label, from, to]) => (
              <button key={label} type="button" className="os-btn tertiary brand" style={{ minHeight: 30, padding: '4px 8px' }}
                onClick={() => onChange({ mode: 'relative', fromDays: from, toDays: to })}>{t(label)}</button>
            ))}
          </div>
          <div className="os-row" style={{ flexWrap: 'nowrap' }}>
            <label className="os-label-s" htmlFor={`${prefix}od-from`}>{t('From D-')}</label>
            <input id={`${prefix}od-from`} className="os-input num" style={{ width: 70 }} type="number" min={0} max={365} value={value.fromDays}
              onChange={(e) => onChange({ ...value, fromDays: num(e.target.value) })} />
            <label className="os-label-s" htmlFor={`${prefix}od-to`}>{t('to D-')}</label>
            <input id={`${prefix}od-to`} className="os-input num" style={{ width: 70 }} type="number" min={0} max={365} value={value.toDays}
              onChange={(e) => onChange({ ...value, toDays: num(e.target.value) })} />
          </div>
          <span className="os-hint">{t('D is the day the wave is built. D-0 is today.')}</span>
        </>
      ) : (
        <div className="os-row" style={{ flexWrap: 'nowrap' }}>
          <label className="os-label-s" htmlFor={`${prefix}od-abs-from`}>{t('From')}</label>
          <input id={`${prefix}od-abs-from`} className="os-input" type="date" style={{ width: 160 }} value={value.from ?? ''} onChange={(e) => onChange({ ...value, from: e.target.value || undefined })} />
          <label className="os-label-s" htmlFor={`${prefix}od-abs-to`}>{t('To')}</label>
          <input id={`${prefix}od-abs-to`} className="os-input" type="date" style={{ width: 160 }} value={value.to ?? ''} onChange={(e) => onChange({ ...value, to: e.target.value || undefined })} />
        </div>
      )}
    </div>
  );
};

/* ---------- group of conditions ---------- */

type Obj = { infoConditions?: InfoCondition[] };

export function ConditionGroup<T extends Obj>({ value, onChange, defs, infoCatalog, infoSources, idPrefix, empty }: {
  value: T;
  onChange: (v: T) => void;
  defs: ConditionDef[];
  infoCatalog: Record<InfoSource, Map<string, Set<string>>>;
  /** Information field sources offered; none = no information field condition. */
  infoSources?: InfoSource[];
  idPrefix: string;
  /** Text shown when the group has no condition. */
  empty: string;
}) {
  const fields = value as unknown as Record<string, unknown>;
  const [menu, setMenu] = useState<string | null>(null);
  const close = () => setMenu(null);
  const toggle = (m: string) => setMenu((cur) => (cur === m ? null : m));
  const set = (key: string, v: unknown) => onChange({ ...value, [key]: v } as T);
  const present = (d: ConditionDef) => fields[d.key] !== undefined;

  const add = (d: ConditionDef) => {
    const init = d.kind === 'list' ? [] : d.kind === 'text' ? '' : d.kind === 'range' || d.kind === 'textRange' ? {} : { mode: 'relative', fromDays: 7, toDays: 1 };
    set(d.key, init);
    setMenu(d.key);
  };
  const remove = (key: string) => {
    const next = { ...fields };
    delete next[key];
    onChange(next as unknown as T);
    close();
  };

  const addInfo = () => {
    const c = { ...newInfoCondition(), source: infoSources![0] };
    set('infoConditions', [...(value.infoConditions ?? []), c]);
    setMenu(`info:${c.id}`);
  };
  const setInfo = (c: InfoCondition) => set('infoConditions', (value.infoConditions ?? []).map((x) => (x.id === c.id ? c : x)));
  const removeInfo = (id: string) => {
    const rest = (value.infoConditions ?? []).filter((x) => x.id !== id);
    if (rest.length) set('infoConditions', rest);
    else remove('infoConditions');
    close();
  };

  const listLabel = (d: Extract<ConditionDef, { kind: 'list' }>, ids: string[]) =>
    ids.length ? ids.map((id) => d.options.find((o) => o.id === id)?.name ?? id).join(', ') : t('(to choose)');

  const items: React.ReactNode[] = [];
  for (const d of defs) {
    if (!present(d)) continue;
    const v = fields[d.key];
    let verb: string;
    let text: string;
    let editor: React.ReactNode;
    let width = 280;
    if (d.kind === 'list') {
      const ids = v as string[];
      verb = t('{field} in', { field: d.label });
      text = listLabel(d, ids);
      editor = (
        <>
          <div className="os-float-head">
            <span className="os-body-l t-secondary">{d.label}</span>
            {d.options.length > 1 && (
              <OsButton kind="tertiary" color="brand" onClick={() => set(d.key, ids.length === d.options.length ? [] : d.options.map((o) => o.id))}>
                {ids.length === d.options.length ? t('None') : t('All')}
              </OsButton>
            )}
          </div>
          {d.options.length === 0 && <div className="os-opt t-secondary">{d.empty}</div>}
          <div style={{ maxHeight: 280, overflowY: 'auto' }}>
            {d.options.map((o) => (
              <div key={o.id}>
                <OsCheckbox checked={ids.includes(o.id)} onChange={() => set(d.key, ids.includes(o.id) ? ids.filter((x) => x !== o.id) : [...ids, o.id])}
                  label={o.name === o.id ? o.id : <span style={{ display: 'flex', flexDirection: 'column' }}><span className="os-label-s">{o.name}</span><span className="os-body-s t-secondary">{o.id}</span></span>} />
              </div>
            ))}
          </div>
        </>
      );
    } else if (d.kind === 'text') {
      verb = t('{field} contains', { field: d.label });
      text = (v as string).trim() || t('(to fill in)');
      width = 360;
      editor = <TextEditor id={`${idPrefix}${d.key}`} value={v as string} placeholder={d.placeholder} onChange={(x) => set(d.key, x)} onDone={close} />;
    } else if (d.kind === 'textRange') {
      verb = t('{field}:', { field: d.label });
      text = textRangeLabel(v as TextRange);
      width = 400;
      editor = <TextRangeEditor id={`${idPrefix}${d.key}`} value={v as TextRange} values={d.values} hint={d.hint} onChange={(x) => set(d.key, x)} />;
    } else if (d.kind === 'range') {
      verb = t('{field}:', { field: d.label });
      text = rangeLabel(v as Range, d.unit);
      editor = <RangeEditor id={`${idPrefix}${d.key}`} value={v as Range} onChange={(x) => set(d.key, x)} />;
    } else {
      verb = t('{field}:', { field: d.label });
      text = orderDateLabel(v as OrderDateFilter);
      width = 440;
      editor = <DateEditor prefix={idPrefix} value={v as OrderDateFilter} onChange={(x) => set(d.key, x)} />;
    }
    items.push(
      <div style={{ position: 'relative' }} key={d.key}>
        <OsTag onClick={() => toggle(d.key)} onClose={() => remove(d.key)}>
          <span className="muted">{verb} </span>
          {text}
        </OsTag>
        {menu === d.key && <OsFloating onClose={close} style={{ width }}>{editor}</OsFloating>}
      </div>,
    );
  }
  for (const c of value.infoConditions ?? []) {
    const label = infoConditionLabel(c);
    const m = `info:${c.id}`;
    items.push(
      <div style={{ position: 'relative' }} key={c.id}>
        <OsTag onClick={() => toggle(m)} onClose={() => removeInfo(c.id)}>
          <span className="muted">{label.prefix} </span>
          {label.value}
        </OsTag>
        {menu === m && (
          <OsFloating onClose={close}>
            <InfoConditionEditor value={c} onChange={setInfo} catalog={infoCatalog} sources={infoSources} />
          </OsFloating>
        )}
      </div>,
    );
  }

  const missing = defs.filter((d) => !present(d));
  return (
    <div className="os-row" style={{ gap: 6 }}>
      {items.map((node, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="os-body-m t-secondary">{t('AND')}</span>}
          {node}
        </React.Fragment>
      ))}
      <div style={{ position: 'relative' }}>
        <OsButton kind="secondary" icon="add" disabled={!missing.length && !infoSources?.length} onClick={() => toggle('add')}>{t('Add condition')}</OsButton>
        {menu === 'add' && (
          <OsFloating onClose={close}>
            {missing.map((d) => (
              <button key={d.key} type="button" className="os-opt" onClick={() => add(d)}>{d.label}</button>
            ))}
            {!!infoSources?.length && <button type="button" className="os-opt" onClick={addInfo}>{t('Information field')}</button>}
          </OsFloating>
        )}
      </div>
      {!items.length && <span className="os-label-s t-secondary">{empty}</span>}
    </div>
  );
}
