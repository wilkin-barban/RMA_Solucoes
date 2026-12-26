import { roundCostInput, settleCostInput } from '../../format.js';
import BrMoneyField from '../../components/BrMoneyField.jsx';
export default function ContractFields({ value, onChange }) {
  const retainer = value.mode === 'RETAINER_WITH_INCLUDED_VISITS';
  return (
    <>
      <label className="text-xs text-muted">Tipo de contrato
        <select className="field mt-1" value={value.contractType} onChange={event => onChange('contractType', event.target.value)}>
          <option value="VARIABLE">Variável</option><option value="FIXED_MONTHLY">Mensal fixo</option>
        </select>
      </label>
      {value.contractType === 'FIXED_MONTHLY' && <label className="text-xs text-muted">Mensalidade (R$)<BrMoneyField name="monthlyFee" className="field mt-1 tabular" required value={value.monthlyFee} onChange={text => onChange('monthlyFee', text)} onBlur={() => onChange('monthlyFee', roundCostInput(settleCostInput(value.monthlyFee)))} /></label>}
      <label className="text-xs text-muted">Prazo de pagamento (dias)<input name="paymentTermDays" className="field mt-1" type="number" min="0" step="1" required value={value.paymentTermDays} onChange={event => onChange('paymentTermDays', event.target.value)} /></label>
      {value.contractType !== 'FIXED_MONTHLY' && <label className="text-xs text-muted">
        Modalidade
        <select className="field mt-1" value={value.mode} onChange={event => onChange('mode', event.target.value)}>
          <option value="HOURLY_FROM_FIRST_VISIT">Por hora desde a primeira visita</option>
          <option value="RETAINER_WITH_INCLUDED_VISITS">Abono com visitas incluídas</option>
        </select>
      </label>}
      {value.contractType !== 'FIXED_MONTHLY' && retainer && (
        <>
          <label className="text-xs text-muted">
            Visitas incluídas
            <input
              name="includedVisits"
              className="field mt-1 tabular"
              type="number"
              min="0"
              step="1"
              value={value.includedVisits}
              onChange={event => onChange('includedVisits', event.target.value)}
            />
          </label>
          <label className="text-xs text-muted">
            Abono mensal (R$)
            <BrMoneyField
              name="retainer"
              className="field mt-1 tabular"
              value={value.retainer}
              onChange={text => onChange('retainer', text)}
              onBlur={() => onChange('retainer', roundCostInput(settleCostInput(value.retainer)))}
            />
          </label>
        </>
      )}
    </>
  );
}
