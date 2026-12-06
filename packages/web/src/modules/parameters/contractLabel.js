import { dateBR } from '../../format.js';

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

/**
 * A short, human label for a contract. Two contracts of the same client and modality must be told
 * apart without reading an opaque identifier, so the earliest vigência (the contract's real start)
 * and the monthly fee are part of the label when they exist.
 */
export function contractLabel(contract, rates = []) {
  if (!contract) return '';
  const type = contractTypeLabel(contract);
  const base = type === 'Mensal fixo' ? type : type === 'Abono'
    ? `${type} ${contract.includedVisits} ${contract.includedVisits === 1 ? 'visita' : 'visitas'}`
    : 'Por hora';
  // Prefer the earliest vigência (when the price really starts); fall back to the creation month so
  // two contracts of the same modality never render the same label.
  const start = [...(rates ?? [])].map(item => item.effectiveFrom).filter(Boolean).sort()[0];
  const created = String(contract.createdAt ?? '').slice(0, 7);
  const reference = start ? `desde ${monthBR(start)}` : created ? `criado em ${monthBR(created)}` : 'sem vigência';
  return [base, reference].filter(Boolean).join(' ');
}

export const contractReference = contract => (contract ? String(contract.id).slice(0, 8) : '');

export { dateBR };
