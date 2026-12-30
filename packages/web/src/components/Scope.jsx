import { contractLabel } from '../modules/parameters/contractLabel.js';
import BrDateField from './BrDateField.jsx';

export default function Scope({ shared, withMonth = true, withContract = true, disabled = false, describedBy }) {
  const { clients, clientId, setClientId, visibleContracts, contractId, setContractId, month, setMonth } = shared;
  const select = (label, value, onChange, options, id) => (
    <label className="text-xs font-medium text-muted" htmlFor={id}>{label}
      <select id={id} className="field mt-1" value={value} disabled={disabled} aria-describedby={describedBy} onChange={event => onChange(event.target.value)}>
        {!options.some(option => option.value === value) && <option value="" disabled>Selecione</option>}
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
      {withContract && (visibleContracts.length > 0
        ? select('Contrato', contractId, setContractId, visibleContracts.map(contract => ({ value: contract.id, label: contractLabel(contract) })), 'scope-contract')
        : <p role="status" className="max-w-56 inline-message inline-message--warn">Sem contrato para este cliente. Crie um em Parâmetros.</p>)}
      {withMonth && <BrDateField kind="month" id="scope-month" label="Mês" value={month} disabled={disabled} describedBy={describedBy} onChange={setMonth} labelClassName="text-xs font-medium text-muted" inputClassName="field mt-1 tabular" />}
    </div>
  );
}
