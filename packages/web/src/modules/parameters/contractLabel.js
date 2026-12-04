import { dateBR } from '../../format.js';

const monthBR = iso => {
  const [year, month] = String(iso ?? '').split('-');
  return year && month ? `${month}/${year}` : '';
};

/**
 * A short, human label for a contract. Two contracts of the same client and modality must be told
 * apart without reading an opaque identifier, so the earliest vigência (the contract's real start)
 * and the monthly fee are part of the label when they exist.
 */
export function contractLabel(contract, rates = []) {
  if (!contract) return '';
  const base = contract.contractType === 'FIXED_MONTHLY'
    ? 'Mensal fixo'
    : contract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS'
      ? `Abono ${contract.includedVisits} ${contract.includedVisits === 1 ? 'visita' : 'visitas'}`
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
