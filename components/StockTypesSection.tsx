// Stock types counted in the available stock of the simulation (OneStock stock types: on_hand, in_transit…).
import React from 'react';
import type { StockCriteria } from '../types';
import { DEFAULT_STOCK_TYPE, KNOWN_STOCK_TYPES } from '../services/rulesets';
import { OsCheckbox } from './os';
import { t } from '../services/i18n';

const LABELS: Record<string, string> = { on_hand: 'Stock on hand', in_transit: 'Stock in transit' };

export const StockTypesSection: React.FC<{
  value?: StockCriteria;
  onChange: (v: StockCriteria) => void;
  /** Stock types found in the stocks read. */
  seen: string[];
}> = ({ value, onChange, seen }) => {
  const selected = value?.stockTypes?.length ? value.stockTypes : [DEFAULT_STOCK_TYPE];
  const all = [...new Set([...KNOWN_STOCK_TYPES, ...seen, ...selected])];
  const toggle = (type: string) => {
    if (!value) return;
    const next = selected.includes(type) ? selected.filter((x) => x !== type) : [...selected, type];
    // At least one stock type stays selected.
    if (next.length) onChange({ ...value, stockTypes: next });
  };
  return (
    <div className="os-col" style={{ gap: 4 }}>
      {!value && <span className="os-label-s t-secondary">{t('Choose the stock points first: the stock types apply to their stock.')}</span>}
      <div className="os-row" style={{ gap: 16 }}>
        {all.map((type) => (
          <span key={type} style={{ opacity: value ? 1 : 0.5, pointerEvents: value ? undefined : 'none' }}>
            <OsCheckbox checked={selected.includes(type)} onChange={() => toggle(type)}
              label={LABELS[type] ? <>{t(LABELS[type])} <span className="t-secondary">({type})</span></> : type} />
          </span>
        ))}
      </div>
    </div>
  );
};
