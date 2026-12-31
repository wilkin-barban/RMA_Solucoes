import { contractLabel } from '../modules/parameters/contractLabel.js';
import { scopeMonths } from '../modules/parameters/contractMonths.js';
import { monthLabel } from '../format.js';

export default function Scope({ shared, withMonth = true, withContract = true, disabled = false, describedBy }) {
  const { clients, clientId, setClientId, visibleContracts, contractId, setContractId, month, setMonth } = shared;
  // The contract dropdown and month options share one list: contracts visible for the active client.
  // shared.contracts is only a fallback for callers that do not supply the filtered list.
  const contracts = visibleContracts ?? shared.contracts ?? [];
  const months = scopeMonths(contracts, contractId, { selectedMonth: month });
  const select = (label, value, onChange, options, id) => (
    <label className="text-xs font-medium text-muted" htmlFor={id}>{label}
      <select id={id} className="field mt-1" value={value} disabled={disabled} aria-describedby={describedBy} onChange={event => onChange(event.target.value)}>
        {!options.some(option => option.value === value) && <option value="" disabled hidden>Selecione</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
  return (
    <div className="scope-grid">
      {clients.length > 0
        ? select('Cliente', clientId, setClientId, clients.map(client => ({ value: client.id, label: client.name })), 'scope-client')
        : <label className="text-xs font-medium text-muted" htmlFor="scope-client">Cliente
            <select id="scope-client" className="field mt-1" value="" disabled aria-describedby={describedBy}>
              <option value="">Nenhum cliente cadastrado</option>
            </select>
          </label>}
      {withContract && (contracts.length > 0
        ? select('Contrato', contractId, setContractId, contracts.map(contract => ({ value: contract.id, label: contractLabel(contract) })), 'scope-contract')
        : <p role="status" className="max-w-56 inline-message inline-message--warn">Sem contrato para este cliente. Crie um em Parâmetros.</p>)}
      {withMonth && <label className="text-xs font-medium text-muted" htmlFor="scope-month">Mês
        <select id="scope-month" className="field mt-1 tabular" value={month} disabled={disabled} aria-describedby={describedBy} onChange={event => setMonth(event.target.value)}>
          {!months.includes(month) && <option value="" disabled hidden>Selecione</option>}
          {months.map(option => <option key={option} value={option}>{monthLabel(option)}</option>)}
        </select>
      </label>}
    </div>
  );
}
