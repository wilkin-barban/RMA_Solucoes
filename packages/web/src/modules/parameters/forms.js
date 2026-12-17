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

/** The exact field that blocks a contract draft, in the operator's words. The wizard
 * and Parâmetros share it so the same amount is never refused by one screen and
 * accepted by the other, and a refusal always names the field to fix instead of a
 * generic "dados inválidos" (auditoria 16/12, A1). Amounts read pt-BR: 600,00,
 * 900,00 and 1.500,00 are all valid. */
export const validateContractDraft = (value, { requirePositiveAmount = true } = {}) => {
  if (value.contractType === 'FIXED_MONTHLY') {
    // A fixed contract born at R$ 0,00 bills nothing and only surfaces later
    // as a wrong month: the amount that defines the modality must be typed
    // in the wizard/Parâmetros, never defaulted (reauditoria 17/12, N3).
    // The zero refusal guards creation; editing an existing contract keeps
    // the previous behavior, so a type-conversion attempt still reaches
    // the server and surfaces its own message.
    if (parseBrlCents(value.monthlyFee) === null)
      return { field: 'monthlyFee', message: 'Informe a mensalidade em reais, por exemplo 1.500,00.' };
    if (requirePositiveAmount && parseBrlCents(value.monthlyFee) <= 0)
      return { field: 'monthlyFee', message: 'Informe uma mensalidade maior que zero, por exemplo 1.500,00.' };
  }
  if (value.contractType !== 'FIXED_MONTHLY' && retainer(value)) {
    if (!/^\d+$/.test(String(value.includedVisits)) || !Number.isSafeInteger(Number(value.includedVisits)))
      return { field: 'includedVisits', message: 'Informe as visitas incluídas como um número inteiro não negativo, por exemplo 1.' };
    if (parseBrlCents(value.retainer) === null)
      return { field: 'retainer', message: 'Informe o abono mensal em reais, por exemplo 600,00.' };
    if (requirePositiveAmount && parseBrlCents(value.retainer) <= 0)
      return { field: 'retainer', message: 'Informe um abono mensal maior que zero, por exemplo 600,00.' };
  }
  if (!/^\d+$/.test(String(value.paymentTermDays)) || !Number.isSafeInteger(Number(value.paymentTermDays)))
    return { field: 'paymentTermDays', message: 'Informe o prazo de pagamento em dias como um número inteiro não negativo, por exemplo 30.' };
  return null;
};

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

