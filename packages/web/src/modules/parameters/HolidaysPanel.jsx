import { dateBR } from '../../format.js';
import { Empty } from '../../components/State.jsx';

const scopeLabels = { national: 'Nacional', state: 'Paraná', municipal: 'Curitiba' };

export default function HolidaysPanel({ holidays, holiday, onChange, onCreate, onDelete }) {
  return (
    <div className="panel p-4 xl:col-span-2">
      <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-[#1E3D4B] pb-2">
        <h2 className="text-sm font-semibold text-[#E6EEF3]">4. Feriados (Globais)</h2>
        <span className="text-xs text-[#9FB3BF]">Regra global para todos os contratos</span>
      </div>

      <div className="mb-3 rounded-lg border border-[#274755] bg-[#0E202B] p-3 text-xs leading-relaxed text-[#CFE0E9]">
        <p>
          Os <strong>feriados são globais</strong> e se aplicam a todos os contratos e clientes. Qualquer atendimento realizado em uma data de feriado tem suas horas classificadas como <strong>especiais (tarifa especial)</strong>, independentemente do dia da semana ou do horário do chamado.
        </p>
      </div>

      <ul className="mb-4 max-h-48 space-y-1 overflow-y-auto text-sm">
        {holidays?.map(item => (
          <li key={item.date} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D3A47] py-1.5">
            <div className="flex items-center gap-2">
              <span className="tabular font-medium text-[#E6EEF3]">{dateBR(item.date)}</span>
              <span className="text-[#9FB3BF]">·</span>
              <span className="text-[#CFE0E9]">{item.name}</span>
              <span className="rounded bg-[#17384A] px-1.5 py-0.5 text-[10px] text-[#8ED9B6]">
                {scopeLabels[item.scope]}
              </span>
            </div>
            <button
              className="btn text-xs"
              type="button"
              aria-label={`Excluir feriado ${item.name}`}
              onClick={() => onDelete(item)}
            >
              Excluir
            </button>
          </li>
        ))}
        {holidays?.length === 0 && (
          <li>
            <Empty>Nenhum feriado.</Empty>
          </li>
        )}
      </ul>

      <form onSubmit={onCreate} className="grid items-end gap-2 border-t border-[#1D3A47] pt-3 sm:grid-cols-4">
        <label className="text-xs text-[#9FB3BF]">
          Data
          <input
            className="field mt-1"
            type="date"
            required
            value={holiday.date}
            onChange={event => onChange('date', event.target.value)}
          />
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
        <label className="text-xs text-[#9FB3BF]">
          Abrangência
          <select className="field mt-1" value={holiday.scope} onChange={event => onChange('scope', event.target.value)}>
            <option value="national">Nacional</option>
            <option value="state">Paraná</option>
            <option value="municipal">Curitiba</option>
          </select>
        </label>
        <button className="btn btn-primary" type="submit">
          Registrar
        </button>
      </form>
    </div>
  );
}
