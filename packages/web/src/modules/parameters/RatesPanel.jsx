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
    <div className="panel min-w-0 p-4 xl:col-span-2">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#E6EEF3]">
          3. Histórico de tarifas por vigência
          {activeContract
            ? ` · ${activeContract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono' : 'Por hora'} (${activeContract.id.slice(0, 8)})`
            : ''}
        </h2>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-[#99B3BF]">
        Cada vigência vale a partir da data «Vigente desde» até você cadastrar uma nova — não é necessário lançar uma por dia. Uma nova vigência nunca altera meses já fechados.
      </p>

      {activeContract?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' && <p className="mb-3 text-xs leading-relaxed text-[#CFE0E9]">No abono, estas tarifas calculam somente as visitas excedentes; as visitas incluídas fazem parte do valor mensal.</p>}
      {activeContract?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' && rates?.length === 0 && <p className="mb-3 text-xs leading-relaxed text-[#E6B78B]" role="status">Este contrato de abono não possui vigência. O abono e as visitas incluídas podem ser fechados sem tarifa, mas cadastre uma vigência antes de cobrar visitas excedentes.</p>}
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
                  <tr key={item.id} className="bg-[#122A36]">
                    <td colSpan={7} className="p-3">
                      <form onSubmit={onSave} className="grid items-end gap-2 sm:grid-cols-4">
                        <RateFields value={editing} onChange={onChangeEditing} />
                        <div className="flex gap-2">
                          <button className="btn btn-primary text-xs" type="submit" disabled={saving}>
                            Salvar vigência
                          </button>
                          <button className="btn text-xs" type="button" disabled={saving} onClick={onCancelEdit}>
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
                  <td className="tabular text-[#9FB3BF]">
                    {item.normalStart}–{item.normalEnd} · {item.extraEnd}
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="btn text-xs"
                        type="button"
                        aria-label={`Editar vigência de ${dateBR(item.effectiveFrom)}`}
                        onClick={() => onStartEdit(item)}
                      >
                        Editar
                      </button>
                      <button
                        className="btn text-xs"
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
                  <Empty>Nenhuma vigência.</Empty>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={onCreate} className="rate-create-form mt-4"><div className="rate-create-head"><h3>Cadastrar nova vigência</h3><span>Os valores passam a valer a partir da data informada.</span></div><div className="rate-create-fields">
        <RateFields value={newRate} onChange={onChangeNew} />
        <button className="btn btn-primary" type="submit" disabled={!canCreate}>
          Nova vigência
        </button>
      </div></form>
    </div>
  );
}
