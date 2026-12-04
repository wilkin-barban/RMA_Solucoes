import { dateBR, dateReading } from '../../format.js';
import { Empty } from '../../components/State.jsx';

const scopeLabels = { national: 'Nacional', state: 'Paraná', municipal: 'Curitiba' };
const scopeOptions = Object.entries(scopeLabels);
const isEnabled = item => item.enabled !== false;

export default function HolidaysPanel({
  holidays,
  holiday,
  onChange,
  onCreate,
  onDelete,
  onToggle,
  editingHoliday,
  savingHoliday,
  creatingHoliday,
  pendingHolidays = [],
  verificationNeeded,
  verifying,
  onStartEdit,
  onChangeEdit,
  onSaveEdit,
  onCancelEdit,
  onRetryVerification
}) {
  const pending = date => pendingHolidays.includes(date);
  return (
    <div className="panel p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-[#1E3D4B] pb-2">
        <h2 className="text-sm font-semibold text-[#E6EEF3]">Feriados (globais)</h2>
        <span className="text-xs text-[#9FB3BF]">Valem para todos os contratos</span>
      </div>

      <div className="mb-3 rounded-lg border border-[#274755] bg-[#0E202B] p-3 text-xs leading-relaxed text-[#CFE0E9]">
        <p>
          Os <strong>feriados são globais</strong> e se aplicam a todos os contratos e clientes. Qualquer atendimento realizado em uma data de feriado ativo tem suas horas classificadas como <strong>especiais (tarifa especial)</strong>, independentemente do dia da semana ou do horário do chamado.
        </p>
        <p className="mt-2">
          Feriados desativados continuam no cadastro, mas deixam de classificar novas horas como especiais. O nome e a abrangência de um feriado podem ser editados; a <strong>data não pode ser alterada</strong>, para preservar o histórico já lançado e os meses enviados para conferência.
        </p>
      </div>

      {verificationNeeded && (
        <div role="status" className="mb-3 rounded-lg border border-[#6B4B22] bg-[#241A10] p-3 text-xs leading-relaxed text-[#E6B78B]">
          <p>
            Não foi possível confirmar o estado atual dos feriados. As alterações dos feriados afetados ficaram bloqueadas para não gravar um estado desatualizado, pois a operação anterior pode ter sido aplicada.
          </p>
          <button className="btn mt-2 text-xs" type="button" disabled={verifying} onClick={onRetryVerification}>
            Verificar novamente
          </button>
        </div>
      )}

      <ul className="mb-4 max-h-48 space-y-1 overflow-y-auto text-sm">
        {holidays?.map(item => {
          const enabled = isEnabled(item);
          if (editingHoliday?.date === item.date) {
            return (
              <li key={item.date} className="border-b border-[#1D3A47] py-1.5">
                <form onSubmit={onSaveEdit} className="grid items-end gap-2 sm:grid-cols-4" aria-label={`Editar feriado de ${dateBR(item.date)}`}>
                  <div className="text-xs text-[#9FB3BF]">
                    Data
                    <span className="tabular mt-1 block font-medium text-[#E6EEF3]">{dateBR(item.date)}</span>
                    <span className="mt-1 block text-[10px] leading-snug">A data não pode ser alterada: o histórico é preservado.</span>
                  </div>
                  <label className="text-xs text-[#9FB3BF]" htmlFor={`holiday-edit-name-${item.date}`}>
                    Nome do feriado
                    <input
                      id={`holiday-edit-name-${item.date}`}
                      className="field mt-1"
                      required
                      maxLength={200}
                      disabled={savingHoliday}
                      value={editingHoliday.name}
                      onChange={event => onChangeEdit('name', event.target.value)}
                    />
                  </label>
                  <label className="text-xs text-[#9FB3BF]" htmlFor={`holiday-edit-scope-${item.date}`}>
                    Abrangência
                    <select
                      id={`holiday-edit-scope-${item.date}`}
                      className="field mt-1"
                      disabled={savingHoliday}
                      value={editingHoliday.scope}
                      onChange={event => onChangeEdit('scope', event.target.value)}
                    >
                      {scopeOptions.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <div className="actions-row actions-row-start">
                    <button className="btn btn-primary text-xs" type="submit" disabled={savingHoliday}>
                      Salvar feriado
                    </button>
                    <button className="btn text-xs" type="button" disabled={savingHoliday} onClick={onCancelEdit}>
                      Cancelar
                    </button>
                  </div>
                </form>
              </li>
            );
          }

          return (
            <li key={item.date} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D3A47] py-1.5">
              <div className="flex items-center gap-2">
                <span className="tabular font-medium text-[#E6EEF3]">{dateBR(item.date)}</span>
                <span className="text-[#9FB3BF]">·</span>
                <span className={enabled ? 'text-[#CFE0E9]' : 'text-[#7F97A3]'}>{item.name}</span>
                <span className="rounded bg-[#17384A] px-1.5 py-0.5 text-[10px] text-[#8ED9B6]">
                  {scopeLabels[item.scope]}
                </span>
              </div>
              <div className="actions-row actions-row-start">
                <label className="flex items-center gap-1.5 text-xs text-[#9FB3BF]" htmlFor={`holiday-enabled-${item.date}`}>
                  <input
                    id={`holiday-enabled-${item.date}`}
                    className="h-4 w-4"
                    type="checkbox"
                    checked={enabled}
                    disabled={pending(item.date)}
                    aria-label={`${enabled ? 'Desativar' : 'Ativar'} o feriado ${item.name} de ${dateBR(item.date)}`}
                    onChange={() => onToggle(item)}
                  />
                  {enabled ? 'Ativo' : 'Inativo'}
                </label>
                <button
                  className="btn text-xs"
                  type="button"
                  aria-label={`Editar feriado ${item.name}`}
                  disabled={pending(item.date) || savingHoliday}
                  onClick={() => onStartEdit(item)}
                >
                  Editar
                </button>
                <button
                  className="btn text-xs"
                  type="button"
                  aria-label={`Excluir feriado ${item.name}`}
                  disabled={pending(item.date) || savingHoliday}
                  onClick={() => onDelete(item)}
                >
                  Excluir
                </button>
              </div>
            </li>
          );
        })}
        {holidays?.length === 0 && (
          <li>
            <Empty>Nenhum feriado.</Empty>
          </li>
        )}
      </ul>

      <form onSubmit={onCreate} className="grid items-end gap-2 border-t border-[#1D3A47] pt-3 sm:grid-cols-4">
        <label className="text-xs text-[#9FB3BF]" htmlFor="holiday-date">
          Data
          <input
            id="holiday-date"
            className="field mt-1"
            type="date"
            required
            value={holiday.date}
            onChange={event => onChange('date', event.target.value)}
          />
          {dateReading(holiday.date) && <span className="field-reading tabular">{dateReading(holiday.date)}</span>}
        </label>
        <label className="text-xs text-[#9FB3BF]" htmlFor="holiday-name">
          Nome do feriado
          <input
            id="holiday-name"
            className="field mt-1"
            required
            maxLength={200}
            value={holiday.name}
            onChange={event => onChange('name', event.target.value)}
          />
        </label>
        <label className="text-xs text-[#9FB3BF]" htmlFor="holiday-scope">
          Abrangência
          <select
            id="holiday-scope"
            className="field mt-1"
            value={holiday.scope}
            onChange={event => onChange('scope', event.target.value)}
          >
            {scopeOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" type="submit" disabled={creatingHoliday}>
          Registrar
        </button>
      </form>
      <p className="mt-2 text-xs leading-relaxed text-[#9FB3BF]">
        Uma data já cadastrada é atualizada ao registrar novamente. Para corrigir apenas o nome ou a abrangência, use «Editar» na lista.
      </p>
    </div>
  );
}
