export const blankRate = () => ({
  effectiveFrom: new Date().toISOString().slice(0, 10),
  normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
  normal: '200', extra: '286', special: '330'
});

export const blankHoliday = () => ({ date: '', name: '', scope: 'national' });

export const blankContract = () => ({ mode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: '0', retainer: '0' });

export const contractDraft = contract => ({
  id: contract.id,
  mode: contract.billingMode,
  includedVisits: String(contract.includedVisits ?? 0),
  retainer: ((contract.retainerFeeCents ?? 0) / 100).toFixed(2)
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

export const contractPayload = value => ({
  billingMode: value.mode,
  includedVisits: retainer(value) ? Number(value.includedVisits) : 0,
  retainerFeeCents: retainer(value) ? Math.round(Number(value.retainer) * 100) : 0
});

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

export const newRatePayload = value => {
  const { lunchMinutes: _lunch, dinnerMinutes: _dinner, ...body } = ratePayload(value, null);
  return body;
};

export const confirmDeletion = message => {
  if (typeof window === 'undefined' || typeof window.confirm !== 'function') return true;
  return window.confirm(message);
};
