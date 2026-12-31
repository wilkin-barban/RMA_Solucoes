import { brl } from '../../format.js';
import { contractLabel, contractReference, contractStatus } from './contractLabel.js';
import { Empty } from '../../components/State.jsx';
import ContractFields from './ContractFields.jsx';

export default function ContractPanel({
  activeClient,
  clientId,
  clientContracts,
  contractId,
  editing,
  saving,
  newContract,
  onActivate,
  onStartEdit,
  onDelete,
  onChangeEditing,
  onSave,
  onCancelEdit,
  onChangeNew,
  onCreate
}) {
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-line-soft pb-2">
        <h2 className="text-sm font-semibold text-text">
          Contratos {activeClient ? `de ${activeClient.name}` : ''}
        </h2>
        <span className="text-xs text-muted">Contratos da mesma modalidade não podem ter vigências sobrepostas</span>
      </div>

      <p className="mb-3 text-sm leading-relaxed text-soft">
        A modalidade comercial (por hora ou abono), visitas incluídas e abono mensal pertencem ao contrato selecionado deste cliente.
      </p>

      <ul className="mb-4 space-y-2 text-sm">
        {clientContracts.map(contract => {
          const isSelected = contract.id === contractId;
          const isEditing = editing?.id === contract.id;
          const status = contractStatus(contract);

          return (
            <li
              key={contract.id}
              className={`rounded-lg border p-3 ${
                isSelected ? 'border-success-line bg-success-bg' : 'border-line-soft bg-field'
              }`}
            >
              {isEditing ? (
                <form onSubmit={onSave} className="space-y-3">
                  <p className="text-xs text-muted">Tipo atual: {contract.contractType === 'FIXED_MONTHLY' ? 'Mensal fixo' : 'Variável'}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <ContractFields value={editing} onChange={onChangeEditing} />
                  </div>
                  <div className="actions-row actions-row-start">
                    <button data-support-target="parameters-save-contract" className="btn btn-primary text-xs" type="submit" disabled={saving}>
                      Salvar contrato
                    </button>
                    <button data-support-target="parameters-cancel-contract" className="btn text-xs" type="button" disabled={saving} onClick={onCancelEdit}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-text">{contractLabel(contract)}</span>
                      {status && (
                        <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${status === 'Vigente' ? 'bg-success-bg text-success' : 'bg-card-hover text-muted'}`}>
                          {status}
                        </span>
                      )}
                      {isSelected && (
                        <span className="rounded bg-success-bg px-1.5 py-0.5 text-xs font-semibold text-success">
                          selecionado
                        </span>
                      )}
                    </div>
                    <span className="tabular text-xs text-muted">{contractReference(contract)}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                    <div>
                      {contract.contractType === 'FIXED_MONTHLY' ? <span>Mensalidade: {brl(contract.monthlyFeeCents)} · Prazo: {contract.paymentTermDays ?? 30} dias</span> : contract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? (
                        <span>
                          <strong>Visitas incluídas:</strong> {contract.includedVisits} ·{' '}
                          <strong>Abono mensal:</strong> {brl(contract.retainerFeeCents)}
                        </span>
                      ) : (
                        <span className="text-muted">Cobrança direta de todas as horas trabalhadas</span>
                      )}
                    </div>
                    <div className="actions-row actions-row-start">
                      {!isSelected && (
                        <button data-support-target="parameters-select-contract"
                          type="button"
                          className="btn btn-primary text-xs"
                          aria-label={`Selecionar contrato ${contractLabel(contract)}`}
                          onClick={() => onActivate(contract.id)}
                        >
                          Selecionar contrato
                        </button>
                      )}
                      <button data-support-target="parameters-edit-contract" className="btn text-xs" type="button" disabled={saving} onClick={() => onStartEdit(contract)}>Editar contrato</button>
                      <button data-support-target="parameters-trash-contract" className="btn text-xs" type="button" disabled={saving} onClick={() => onDelete(contract)}>Mover para a lixeira</button>
                    </div>
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {clientContracts.length === 0 && (
          <li>
            <Empty>{activeClient ? `${activeClient.name} ainda não tem contrato. Crie um abaixo para cadastrar vigências.` : 'Selecione um cliente para ver os contratos.'}</Empty>
          </li>
        )}
      </ul>

      {/* The create form is its own section, titled as such: after editing a
          contract above, its blank fields read as a new contract, never as
          the edited one's values (reauditoria 17/12, N5). */}
      <div className="border-t border-line-soft pt-3">
        <h3 className="text-sm font-semibold text-text">Novo contrato</h3>
        <p className="mb-2 text-xs text-muted">
          Este formulário cria um contrato novo{activeClient ? ` para ${activeClient.name}` : ''}; ele não altera o contrato selecionado acima.
        </p>
        <form onSubmit={onCreate} className="grid items-end gap-2 sm:grid-cols-2" aria-label="Novo contrato">
          <ContractFields value={newContract} onChange={onChangeNew} />
          <button data-support-target="parameters-contract" className="btn btn-primary contract-create-button" type="submit" disabled={!clientId}>
            Criar contrato
          </button>
        </form>
      </div>
    </div>
  );
}
