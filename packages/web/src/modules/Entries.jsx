import { useEffect, useMemo, useState } from 'react';
import { api, parameterError } from '../api.js';
import { VisitCalculation } from './Overview.jsx';
import { brl, dateBR, hours } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const blank = { date: localDate(), start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, note: '', equipmentIds: [], materials: 0 };

export function PreviewContext({ breakdown, preview, date, attendance, month }) {
  if (!breakdown) return <p className="mt-2 text-[#9FB3BF]">Contexto mensal indisponível. Tente novamente.</p>;
  return <div className="mt-2 leading-relaxed text-[#CFE0E9]">
    <p>Contexto de {month}, antes desta prévia: abono mensal {brl(breakdown.retainerFeeCents)}; visitas incluídas utilizadas: {breakdown.includedUsed} de {breakdown.includedVisits}; visitas excedentes: {breakdown.excessVisits}.</p>
    {date.slice(0, 7) !== month ? <p>A data da visita pertence a outro mês. Selecione esse mês para consultar sua posição e contexto.</p> : breakdown.modality === 'RETAINER_WITH_INCLUDED_VISITS' && attendance === 'BILLED' && (() => {
      const position = (breakdown.visits ?? []).filter(visit => visit.attendance === 'BILLED' && visit.date <= date).length + 1;
      return <p>{position}ª visita cobrada do mês: {preview.included ? 'incluída no abono' : `${Math.max(1, position - breakdown.includedVisits)}ª visita excedente`}. A posição considera a data e os lançamentos já registrados; inserir uma visita anterior pode alterar as seguintes.</p>;
    })()}
  </div>;
}

export default function Entries({ shared }) {
  const { contractId, month, clients } = shared;
  const [entries, setEntries] = useState(null);
  const [equipments, setEquipments] = useState([]);
  const [form, setForm] = useState(blank);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();
  const [busy, setBusy] = useState(false);

  const load = () => api.entries(contractId, month).then(setEntries).catch(problem => setError(parameterError(problem)));
  useEffect(() => {
    if (!contractId) return;
    setEntries(null); setError('');
    load();
    const clientId = shared.contracts.find(contract => contract.id === contractId)?.clientId;
    api.equipments(clientId).then(setEquipments).catch(() => setEquipments([]));
  }, [contractId, month]);

  useEffect(() => {
    let active = true;
    setSummary(null);
    if (contractId && month) api.summary(contractId, month).then(data => { if (active) setSummary(data); }).catch(problem => { if (active) setError(parameterError(problem)); });
    return () => { active = false; };
  }, [contractId, month, entries]);

  const payload = useMemo(() => ({
    clientUuid: crypto.randomUUID(), contractId, date: form.date, attendance: form.attendance,
    start: form.attendance === 'ABSENCE' ? undefined : form.start, end: form.attendance === 'ABSENCE' ? undefined : form.end,
    lunch: form.lunch, dinner: form.dinner, holiday: form.holiday, note: form.note || undefined,
    equipmentIds: form.equipmentIds, materials: form.materials ? [{ description: 'Material', quantity: 1 }] : []
  }), [form, contractId]);

  useEffect(() => {
    if (!contractId || form.attendance === 'ABSENCE' || !form.start || !form.end) { setPreview(null); setPreviewError(''); return; }
    let active = true;
    setPreview(null); setPreviewError('');
    const timer = setTimeout(() => { api.createPreview(payload).then(data => { if (active) setPreview(data); }).catch(problem => { if (active) { setPreview(null); setPreviewError(parameterError(problem)); } }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [payload, contractId]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await api.createEntry(payload); setForm({ ...blank, date: form.date }); await load(); }
    catch (problem) { setError(parameterError(problem)); }
    finally { setBusy(false); }
  }

  function update(key, value) { setForm(previous => ({ ...previous, [key]: value })); }

  const clientName = clients.find(client => client.id === shared.contracts.find(contract => contract.id === contractId)?.clientId)?.name;

  return (
    <section aria-labelledby="entries-title">
      <div className="module-head">
        <h1 id="entries-title">Lançamentos</h1>
        <div className="flex items-center gap-3">
          <span>{month}</span>
          <HelpButton moduleId="entries" />
        </div>
      </div>
      <Scope shared={shared} />
      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold">Novo atendimento · {clientName}</h2>
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-[#9FB3BF]">Data<input className="field mt-1" type="date" required value={form.date} onChange={event => update('date', event.target.value)} /></label>
            <label className="text-xs text-[#9FB3BF]">Tipo<select className="field mt-1" value={form.attendance} onChange={event => update('attendance', event.target.value)}>
              <option value="BILLED">Cobrado</option><option value="UNBILLED_SERVICE">Sem cobrança</option><option value="ABSENCE">Ausência</option>
            </select></label>
            {form.attendance !== 'ABSENCE' && <>
              <label className="text-xs text-[#9FB3BF]">Início<input className="field mt-1" type="time" required value={form.start} onChange={event => update('start', event.target.value)} /></label>
              <label className="text-xs text-[#9FB3BF]">Fim<input className="field mt-1" type="time" required value={form.end} onChange={event => update('end', event.target.value)} /></label>
            </>}
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs text-[#9FB3BF]">Pausas e feriado</legend>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.lunch} onChange={event => update('lunch', event.target.checked)} /> Almoço (1h)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.dinner} onChange={event => update('dinner', event.target.checked)} /> Janta (1h)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.holiday} onChange={event => update('holiday', event.target.checked)} /> Feriado</label>
              </div>
            </fieldset>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs text-[#9FB3BF]">Equipamentos</legend>
              <div className="flex flex-wrap gap-3 text-xs">
                {equipments.map(equipment => (
                  <label key={equipment.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={form.equipmentIds.includes(equipment.id)} onChange={event => update('equipmentIds', event.target.checked ? [...form.equipmentIds, equipment.id] : form.equipmentIds.filter(id => id !== equipment.id))} />
                    {equipment.name}
                  </label>
                ))}
                {equipments.length === 0 && <span className="text-[#9FB3BF]">Nenhum equipamento cadastrado.</span>}
              </div>
            </fieldset>
            <label className="text-xs text-[#9FB3BF] sm:col-span-2">Observação<textarea className="field mt-1" rows={2} maxLength={2000} value={form.note} onChange={event => update('note', event.target.value)} /></label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={Boolean(form.materials)} onChange={event => update('materials', event.target.checked ? 1 : 0)} /> Registrar material</label>
            <div className="flex items-end justify-end"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar lançamento'}</button></div>
          </form>
          {previewError && <p className="mt-4 text-sm text-[#E6B78B]" role="status">{previewError}</p>}
          {preview && (
            <div className="mt-4 rounded-lg border border-[#2B4B59] bg-[#102B37] p-3 text-xs" aria-live="polite">
              <p className="mb-1 font-semibold text-[#CFE0E9]">Como este total foi calculado — prévia da visita</p>
              <PreviewContext breakdown={summary?.breakdown} preview={preview} date={form.date} attendance={form.attendance} month={month} />
              <VisitCalculation visit={{ ...preview, date: form.date, start: form.start, end: form.end, attendance: form.attendance }} />
              <p className="tabular text-[#9FB3BF]">Normal {hours(preview.normalMinutes)} · Extra {hours(preview.extraMinutes)} · Especial {hours(preview.specialMinutes)} · Total {hours(preview.totalMinutes)}</p>
              <p className="tabular mt-1 text-base font-semibold text-[#8ED9B6]">{brl(preview.amountCents)}</p>
            </div>
          )}
        </div>
        <div className="panel overflow-hidden">
          <h2 className="border-b border-[#274755] px-4 py-3 text-sm font-semibold">Lançamentos de {month}</h2>
          {!entries && <div className="p-4"><Loading /></div>}
          {entries && entries.length === 0 && <div className="p-4"><Empty>Nenhum lançamento neste mês.</Empty></div>}
          {entries && entries.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Data</th><th>Tipo</th><th>Início</th><th>Fim</th><th className="num">Valor</th></tr></thead>
                <tbody>
                  {entries.map(entry => (
                    <tr key={entry.id}>
                      <td className="tabular">{dateBR(entry.date)}</td>
                      <td>{entry.attendance === 'BILLED' ? 'Cobrado' : entry.attendance === 'ABSENCE' ? 'Ausência' : 'Sem cobrança'}</td>
                      <td className="tabular">{entry.start ?? '—'}</td>
                      <td className="tabular">{entry.end ?? '—'}</td>
                      <td className="num"><EntryAmount id={entry.id} contractId={contractId} month={month} onLoaded={() => {}} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function EntryAmount({ id }) {
  const [amount, setAmount] = useState(null);
  useEffect(() => { let alive = true; api.calculation(id).then(data => { if (alive) setAmount(data.amountCents); }).catch(() => {}); return () => { alive = false; }; }, [id]);
  return <span className="tabular">{amount === null ? '…' : brl(amount)}</span>;
}
