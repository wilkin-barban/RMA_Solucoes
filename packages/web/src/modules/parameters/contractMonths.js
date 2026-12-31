import { currentMonth } from '../../format.js';

const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value ?? ''));
const monthIndex = key => { const [year, month] = key.split('-').map(Number); return year * 12 + month - 1; };
const monthKey = index => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
const monthOf = value => {
  const key = String(value ?? '').slice(0, 7);
  return validMonth(key) ? key : '';
};

/**
 * The months a contract already covers, from its vigências. A closed vigência lists only the
 * months inside its window; an open one reaches the current (or selected) month. The selected
 * month always stays available so a persisted scope outside the vigência is never silently lost.
 * With no usable vigência (missing/failed rates), the current and selected years stay navigable.
 */
export function contractMonths(contract, { rates = contract?.rates, todayMonth = currentMonth(), selectedMonth = '' } = {}) {
  const keys = new Set();
  const current = validMonth(todayMonth) ? todayMonth : '';
  const selected = validMonth(selectedMonth) ? selectedMonth : '';
  const horizon = [current, selected].filter(Boolean).sort().at(-1) ?? '';
  let covered = false;
  for (const rate of rates ?? []) {
    const start = monthOf(rate?.effectiveFrom);
    if (!start) continue;
    const end = monthOf(rate?.effectiveTo) || (horizon && horizon > start ? horizon : start);
    const first = monthIndex(start), last = monthIndex(end);
    for (let index = first; index <= last; index += 1) {
      keys.add(monthKey(index));
      covered = true;
    }
  }
  if (selected) keys.add(selected);
  if (!covered) {
    const years = new Set([current, selected].filter(Boolean).map(month => month.slice(0, 4)));
    for (const year of years) {
      for (let month = 1; month <= 12; month += 1) keys.add(`${year}-${String(month).padStart(2, '0')}`);
    }
  }
  return [...keys].sort();
}

/** The month choices of the scope card: the selected contract's months, or every visible contract's months before one is chosen. */
export function scopeMonths(contracts = [], contractId = '', options = {}) {
  const list = Array.isArray(contracts) ? contracts : [];
  const selected = list.find(contract => contract?.id === contractId);
  if (selected) return contractMonths(selected, options);
  return contractMonths({ rates: list.flatMap(contract => contract?.rates ?? []) }, options);
}
