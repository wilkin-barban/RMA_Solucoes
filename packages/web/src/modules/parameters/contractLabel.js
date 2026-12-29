import { brl, dateBR } from '../../format.js';

const monthBR = iso => {
  const [year, month] = String(iso ?? '').split('-');
  return year && month ? `${month}/${year}` : '';
};

export function contractTypeLabel(contract) {
  if (!contract) return '';
  if (contract.contractType === 'FIXED_MONTHLY' || contract.modality === 'FIXED_MONTHLY') return 'Mensal fixo';
  if ((contract.billingMode ?? contract.modality) === 'RETAINER_WITH_INCLUDED_VISITS') return 'Abono';
  if ((contract.billingMode ?? contract.modality) === 'HOURLY_FROM_FIRST_VISIT') return 'Por hora';
  return contract.contractType === 'VARIABLE' ? 'Variável' : contract.contractType ?? '';
}

const ratesOf = (contract, rates) => [...(rates ?? contract?.rates ?? [])]
  .filter(item => item?.effectiveFrom)
  .sort((a, b) => String(a.effectiveFrom).localeCompare(String(b.effectiveFrom)));

/**
 * The contract's vigência span as the operator reads it: a closed interval «08/2026–10/2026», a
 * single month «11/2026», or an open one «desde 12/2026». Null when there is no vigência to read.
 */
export function contractPeriod(contract, rates) {
  const list = ratesOf(contract, rates);
  if (!list.length) return null;
  const start = monthBR(list[0].effectiveFrom);
  if (list.some(item => !item.effectiveTo)) return `desde ${start}`;
  const end = monthBR(list.map(item => item.effectiveTo).sort().at(-1));
  return end === start ? start : `${start}–${end}`;
}

/**
 * One label for a contract, the same in every view (Santa Clara review, 29/12/2026): modality ·
 * vigência span · monthly fee when the modality has one — «Mensal fixo · 08/2026–10/2026 ·
 * R$ 1.500/mês», «Por hora · 11/2026». Two contracts of the same client and modality are told
 * apart by their vigência, never by an opaque identifier. The rates may come as the second
 * argument or attached to the contract (`contract.rates`, as the app shell loads them); without
 * any vigência the label falls back to the creation month.
 */
export function contractLabel(contract, rates) {
  if (!contract) return '';
  const type = contractTypeLabel(contract);
  const base = type === 'Mensal fixo' ? type : type === 'Abono'
    ? `${type} ${contract.includedVisits} ${contract.includedVisits === 1 ? 'visita' : 'visitas'}`
    : type === 'Variável' ? type
    : 'Por hora';
  const period = contractPeriod(contract, rates);
  const created = String(contract.createdAt ?? '').slice(0, 7);
  const reference = period ?? (created ? `criado em ${monthBR(created)}` : 'sem vigência');
  const fee = (contract.contractType === 'FIXED_MONTHLY' || contract.modality === 'FIXED_MONTHLY')
    ? contract.monthlyFeeCents
    : (contract.billingMode ?? contract.modality) === 'RETAINER_WITH_INCLUDED_VISITS'
      ? contract.retainerFeeCents
      : null;
  return [base, reference, fee != null && fee > 0 ? `${brl(fee)}/mês` : ''].filter(Boolean).join(' · ');
}

/**
 * D3 (Santa Clara review, 29/12/2026): the contract state is derived from its vigências — there
 * is no close action and no stored state. A contract whose vigências all ended before today is
 * «Encerrado»; one with an open vigência or one still running is «Vigente». Without vigências
 * there is nothing to derive, so the state is null and no badge is shown.
 */
export function contractStatus(contract, rates, today = new Date()) {
  const list = ratesOf(contract, rates);
  if (!contract || !list.length) return null;
  if (list.some(item => !item.effectiveTo)) return 'Vigente';
  const lastEnd = list.map(item => item.effectiveTo).sort().at(-1);
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return lastEnd < todayIso ? 'Encerrado' : 'Vigente';
}

export const contractReference = contract => (contract ? String(contract.id).slice(0, 8) : '');

export { dateBR };
