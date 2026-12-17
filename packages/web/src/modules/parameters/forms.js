import { brlInput, parseBrlCents } from '../../format.js';
export const blankRate = () => ({
  effectiveFrom: new Date().toISOString().slice(0, 10),
  normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
  effectiveTo: '', lunchMinutes: '60', dinnerMinutes: '60',
  normal: '200', extra: '286', special: '330'
});

export const blankHoliday = () => ({ date: '', name: '', scope: 'national' });

// A new contract for a client who already bills a certain way should not start from an unrelated
// default: the caller passes the terms in use, and anything omitted keeps the neutral default.
export const blankContract = (defaults = {}) => ({
  mode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: '0', retainer: '0,00', contractType: 'VARIABLE', monthlyFee: '0,00', paymentTermDays: '30',
  ...defaults
});

export const contractDraft = contract => ({
  id: contract.id,
  mode: contract.billingMode,
  includedVisits: String(contract.includedVisits ?? 0),
  retainer: brlInput(contract.retainerFeeCents ?? 0),
  contractType: contract.contractType ?? 'VARIABLE',
  originalType: contract.contractType ?? 'VARIABLE',
  legacyType: contract.contractType == null,
  monthlyFee: brlInput(contract.monthlyFeeCents ?? 0),
  paymentTermDays: String(contract.paymentTermDays ?? 30)
});

export const rateDraft = item => ({
  id: item.id,
  effectiveFrom: item.effectiveFrom,
  effectiveTo: item.effectiveTo,
  normalStart: item.normalStart,
  normalEnd: item.normalEnd,
  extraEnd: item.extraEnd,
  normal: (item.normalRateCents / 100).toFixed(2),
  extra: (item.extraRateCents / 100).toFixed(2),
  special: (item.specialRateCents / 100).toFixed(2),
  lunchMinutes: item.lunchMinutes,
  dinnerMinutes: item.dinnerMinutes
});

const retainer = value => value.mode === 'RETAINER_WITH_INCLUDED_VISITS';

export const contractPayload = value => {
  const converting = value.id && value.originalType !== value.contractType;
  const fixed = value.contractType === 'FIXED_MONTHLY';
  return {
    // A new fixed contract may inherit the reference contract's retainer mode as a hidden
    // default; fixed terms have no retainer, so the mode is always hourly-shaped.
    billingMode: fixed ? 'HOURLY_FROM_FIRST_VISIT' : value.mode,
    includedVisits: !fixed && retainer(value) ? Number(value.includedVisits) : 0,
    retainerFeeCents: !fixed && retainer(value) ? parseBrlCents(value.retainer) ?? NaN : 0,
    ...(!value.legacyType || converting ? { contractType: value.contractType } : {}),
    ...(fixed ? { monthlyFeeCents: parseBrlCents(value.monthlyFee) ?? NaN } : {}),
    paymentTermDays: Number(value.paymentTermDays)
  };
};

export const ratePayload = (value, effectiveTo) => ({
  effectiveFrom: value.effectiveFrom,
  effectiveTo,
  normalStart: value.normalStart,
  normalEnd: value.normalEnd,
  extraEnd: value.extraEnd,
  normalRateCents: Math.round(Number(value.normal) * 100),
  extraRateCents: Math.round(Number(value.extra) * 100),
  specialRateCents: Math.round(Number(value.special) * 100),
  lunchMinutes: Number(value.lunchMinutes ?? 60),
  dinnerMinutes: Number(value.dinnerMinutes ?? 60)
});

export const newRatePayload = value => ratePayload(value, value.effectiveTo || null);

