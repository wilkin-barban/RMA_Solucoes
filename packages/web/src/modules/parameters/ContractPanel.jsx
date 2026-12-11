import { brl } from '../../format.js';
import { contractLabel, contractReference } from './contractLabel.js';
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
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-[#1E3D4B] pb-2">
        <h2 className="text-sm font-semibold text-[#E6EEF3]">
          Contratos {activeClient ? `de ${activeClient.name}` : ''}
        </h2>
        <span className="text-xs text-[#9FB3BF]">Um por modalidade comercial</span>
      </div>

      <p className="mb-3 text-xs leading-relaxed text-[#9FB3BF]">
        A modalidade comercial (por hora ou abono), visitas incluídas e abono mensal pertencem ao contrato selecionado deste cliente.
      </p>

      <ul className="mb-4 space-y-2 text-sm">
        {clientContracts.map(contract => {
          const isSelected = contract.id === contractId;
          const isEditing = editing?.id === contract.id;

          return (
            <li
              key={contract.id}
              className={`rounded-lg border p-3 ${
                isSelected ? 'border-[#3C8A6A] bg-[#122A26]' : 'border-[#1D3A47] bg-[#0F2430]'
              }`}
            >
              {isEditing ? (
                <form onSubmit={onSave} className="space-y-3">
                  <p className="text-xs text-[#9FB3BF]">Tipo atual: {contract.contractType === 'FIXED_MONTHLY' ? 'Mensal fixo' : 'Variável'}</p>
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
                      <span className="font-semibold text-[#E6EEF3]">{contractLabel(contract)}</span>
                      {isSelected ? (
                        <span className="rounded bg-[#1B4332] px-1.5 py-0.5 text-[10px] font-semibold text-[#8ED9B6]">
                          selecionado
                        </span>
                      ) : (
                        <button data-support-target="parameters-select-contract"
                          type="button"
                          className="text-[11px] text-[#4C8FB0] underline hover:text-[#8ED9B6]"
                          onClick={() => onActivate(contract.id)}
                        >
                          selecionar
                        </button>
                      )}
                    </div>
                    <span className="tabular text-[11px] text-[#9FB3BF]">{contractReference(contract)}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#CFE0E9]">
                    <div>
                      {contract.contractType === 'FIXED_MONTHLY' ? <span>Mensalidade: {brl(contract.monthlyFeeCents)} · Prazo: {contract.paymentTermDays ?? 30} dias</span> : contract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? (
                        <span>
                          <strong>Visitas incluídas:</strong> {contract.includedVisits} ·{' '}
                          <strong>Abono mensal:</strong> {brl(contract.retainerFeeCents)}
                        </span>
                      ) : (
                        <span className="text-[#9FB3BF]">Cobrança direta de todas as horas trabalhadas</span>
                      )}
                    </div>
                    <div className="actions-row actions-row-start">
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

      <form onSubmit={onCreate} className="grid items-end gap-2 border-t border-[#1D3A47] pt-3 sm:grid-cols-2">
        <ContractFields value={newContract} onChange={onChangeNew} />
        <button data-support-target="parameters-contract" className="btn btn-primary contract-create-button" type="submit" disabled={!clientId}>
          Criar contrato
        </button>
      </form>
    </div>
  );
}
