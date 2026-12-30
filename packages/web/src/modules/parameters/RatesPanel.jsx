import { brl, dateBR } from '../../format.js';
import { Empty } from '../../components/State.jsx';
import RateFields from './RateFields.jsx';

export default function RatesPanel({
  rates,
  error,
  activeContract,
  editing,
  saving,
  newRate,
  canCreate,
  onStartEdit,
  onChangeEditing,
  onSave,
  onCancelEdit,
  onDelete,
  onChangeNew,
  onCreate
}) {
  return (
    <div className="panel min-w-0 p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 data-support-target="parameters-rates" className="text-sm font-semibold text-text">Tarifas por vigência</h3>
      </div>
      <details className="card-description">
        <summary data-support-target="parameters-rates-description">Descrição</summary>
        <div className="card-description-panel">
          <p>Estas tarifas valem só para este contrato. Outros clientes e contratos têm as suas próprias vigências. Cada vigência vale da data «Vigente desde» até você cadastrar a seguinte, e nunca altera meses já fechados.</p>
          {activeContract?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' && <p>No abono, estas tarifas calculam somente as visitas excedentes; as visitas incluídas fazem parte do valor mensal.</p>}
        </div>
      </details>

      {activeContract?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' && rates?.length === 0 && <p className="mb-3 inline-message inline-message--warn" role="status">Este contrato de abono não possui vigência. O abono e as visitas incluídas podem ser fechados sem tarifa, mas cadastre uma vigência antes de cobrar visitas excedentes.</p>}
      <div className="overflow-x-auto" role="region" aria-label="Histórico de tarifas por vigência" tabIndex={0}>
        <table className="table">
          <thead>
            <tr>
              <th>Desde</th>
              <th>Até</th>
              <th className="num">Normal</th>
              <th className="num">Extra</th>
              <th className="num">Especial</th>
              <th>Faixas</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {!rates && (
              <tr>
                <td colSpan={7}>{error ? 'Não foi possível carregar as vigências.' : 'Carregando vigências…'}</td>
              </tr>
            )}
            {rates?.map(item => {
              if (editing?.id === item.id) {
                return (
                  <tr key={item.id} className="bg-card-deep">
                    <td colSpan={7} className="p-3">
                      <form onSubmit={onSave} className="grid items-start gap-2 sm:grid-cols-4">
                        <RateFields value={editing} onChange={onChangeEditing} />
                        <div className="actions-row actions-row-start">
                          <button data-support-target="parameters-save-rate" className="btn btn-primary text-xs" type="submit" disabled={saving}>
                            Salvar vigência
                          </button>
                          <button data-support-target="parameters-cancel-rate" className="btn text-xs" type="button" disabled={saving} onClick={onCancelEdit}>
                            Cancelar
                          </button>
                        </div>
                      </form>
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={item.id}>
                  <td className="tabular">{dateBR(item.effectiveFrom)}</td>
                  <td className="tabular">{item.effectiveTo ? dateBR(item.effectiveTo) : '—'}</td>
                  <td className="num">{brl(item.normalRateCents)}</td>
                  <td className="num">{brl(item.extraRateCents)}</td>
                  <td className="num">{brl(item.specialRateCents)}</td>
                  <td className="tabular text-muted">
                    {item.normalStart}–{item.normalEnd} · {item.extraEnd}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="btn text-xs"
                        type="button"
                        data-support-target="parameters-edit-rate"
                        aria-label={`Editar vigência de ${dateBR(item.effectiveFrom)}`}
                        onClick={() => onStartEdit(item)}
                      >
                        Editar
                      </button>
                      <button data-support-explain="parameters-delete-rate"
                        className="btn btn-danger text-xs"
                        type="button"
                        aria-label={`Excluir vigência de ${dateBR(item.effectiveFrom)}`}
                        onClick={() => onDelete(item)}
                      >
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rates?.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <Empty>Nenhuma vigência cadastrada. Cadastre a primeira abaixo.</Empty>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={onCreate} className="rate-create-form mt-4" aria-label="Cadastrar nova vigência"><div className="rate-create-head"><h3>Cadastrar nova vigência</h3><span>Os valores passam a valer a partir da data informada, só neste contrato. Se a vigência anterior estiver aberta (sem «Válida até»), ela termina sozinha no dia anterior ao início desta — mesmo que você preencha o «Válida até» desta.</span></div><div className="rate-create-fields">
        <RateFields value={newRate} onChange={onChangeNew} />
        <button data-support-target="parameters-new-rate" className="btn btn-primary" type="submit" disabled={!canCreate}>
          Nova vigência
        </button>
      </div></form>
    </div>
  );
}
