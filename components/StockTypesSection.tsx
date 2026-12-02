// Stock types counted in the available stock of the simulation (OneStock stock types: on_hand, in_transit…),
// chosen in a drop-down list with several choices.
import React, { useState } from 'react';
import type { StockCriteria } from '../types';
import { DEFAULT_STOCK_TYPE, KNOWN_STOCK_TYPES } from '../services/rulesets';
import { OsCheckbox, OsFloating, OsIcon } from './os';
import { t } from '../services/i18n';

const LABELS: Record<string, string> = { on_hand: 'Stock on hand', in_transit: 'Stock in transit' };

export const StockTypesSection: React.FC<{
  value?: StockCriteria;
  onChange: (v: StockCriteria) => void;
  /** Stock types found in the stocks read. */
  seen: string[];
  /** Stock types of the site configuration (GET /configurations), with their names. */
  configured?: { id: string; name: string }[];
}> = ({ value, onChange, seen, configured = [] }) => {
  const [open, setOpen] = useState(false);
  const selected = value?.stockTypes?.length ? value.stockTypes : [DEFAULT_STOCK_TYPE];
  const all = [...new Set([...configured.map((c) => c.id), ...KNOWN_STOCK_TYPES, ...seen, ...selected])];
  const name = (type: string) => {
    if (LABELS[type]) return t(LABELS[type]);
    const n = configured.find((c) => c.id === type)?.name;
    return n && n !== type ? n : type;
  };
  const toggle = (type: string) => {
    if (!value) return;
    const next = selected.includes(type) ? selected.filter((x) => x !== type) : [...selected, type];
    // At least one stock type stays selected.
    if (next.length) onChange({ ...value, stockTypes: next });
  };

  return (
    <div className="os-col" style={{ gap: 4 }}>
      <div style={{ position: 'relative', maxWidth: 420 }}>
        <button type="button" className="os-input" disabled={!value} aria-haspopup="listbox" aria-expanded={open} aria-label={t('Stock types')}
          onClick={() => setOpen((v) => !v)}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', textAlign: 'left', cursor: value ? 'pointer' : 'default' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.map(name).join(', ')}</span>
          <OsIcon icon="arrow-drop-down" size="s" />
        </button>
        {open && value && (
          <OsFloating onClose={() => setOpen(false)} style={{ width: '100%' }}>
            <div role="listbox" aria-multiselectable="true" style={{ maxHeight: 280, overflowY: 'auto' }}>
              {all.map((type) => (
                <div key={type}>
                  <OsCheckbox checked={selected.includes(type)} onChange={() => toggle(type)}
                    label={<>{name(type)}{name(type) !== type && <span className="t-secondary"> ({type})</span>}</>} />
                </div>
              ))}
            </div>
          </OsFloating>
        )}
      </div>
      {!value && <span className="os-label-s t-secondary">{t('Choose the stock points first: the stock types apply to their stock.')}</span>}
    </div>
  );
};
