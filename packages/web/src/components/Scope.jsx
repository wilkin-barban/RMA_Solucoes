import { contractTypeLabel } from '../modules/parameters/contractLabel.js';

export default function Scope({ shared, withMonth = true, withContract = true }) {
  const { clients, clientId, setClientId, visibleContracts, contractId, setContractId, month, setMonth } = shared;
  const select = (label, value, onChange, options, id) => (
    <label className="text-xs font-medium text-[#9FB3BF]" htmlFor={id}>{label}
      <select id={id} className="field mt-1 min-w-40" value={value} onChange={event => onChange(event.target.value)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3">
      {clients.length > 0
        ? select('Cliente', clientId, value => { setClientId(value); const next = shared.contracts.find(contract => contract.clientId === value); setContractId(next?.id ?? ''); }, clients.map(client => ({ value: client.id, label: client.name })), 'scope-client')
        : <label className="text-xs font-medium text-[#9FB3BF]" htmlFor="scope-client">Cliente
            <select id="scope-client" className="field mt-1 min-w-40" value="" disabled>
              <option value="">Nenhum cliente cadastrado</option>
            </select>
          </label>}
      {withContract && (visibleContracts.length > 0
        ? select('Contrato', contractId, setContractId, visibleContracts.map(contract => ({ value: contract.id, label: `${contractTypeLabel(contract)} · ${contract.id.slice(0, 8)}` })), 'scope-contract')
        : <p className="max-w-56 text-xs text-[#9FB3BF]">Sem contrato para este cliente. Crie um em Parâmetros.</p>)}
      {withMonth && <label className="text-xs font-medium text-[#9FB3BF]" htmlFor="scope-month">Mês
        <input id="scope-month" className="field mt-1" type="month" value={month} onChange={event => setMonth(event.target.value)} />
      </label>}
    </div>
  );
}
