import { issueCode } from './support-assistance.mjs';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api, closedMonthMessage, parameterError } from '../api.js';
import { buildPhotoPreview } from '../photoPreview.js';
import { VisitCalculation } from './Overview.jsx';
import { brl, brlInput, dateBR, dateReading, equalWindowRefusal, futureVisitConfirmation, holidayNames, hours, isAcceptedDate, longVisitConfirmation, monthLabel, neutralDateForMonth, parseBrlCents, settleCostInput, settleDateInput, visitDays, visitDaysReading } from '../format.js';
import BrMoneyField from '../components/BrMoneyField.jsx';
import Scope from '../components/Scope.jsx';
import BrDateField, { BrTimeField } from '../components/BrDateField.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import { BusyLabel, SaveFeedback, useSaveAction } from '../components/SaveFeedback.jsx';

const blank = { start: '08:00', end: '17:00', attendance: 'BILLED', lunch: false, dinner: false, holiday: false, note: '', equipmentIds: [], chargeTreatment: '' };
// A fresh draft is built for the scope it belongs to, never from a module-level date captured at
// load or from the previous client: today inside the selected month, its first day otherwise
// (auditoria 17/12, H4).
const blankFor = month => ({ ...blank, date: neutralDateForMonth(month) });
// An absence has no clock window and no amount to calculate, so its preview is a local zero
// instead of a request: the operator still sees, before saving, what the record is worth.
const absencePreview = { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: 0, schedule: null, included: false, workedMinutes: 0 };
// E4 (auditoria 1712I): the missing-vigência warning read the same for every visit
// type, although only a charged visit is actually blocked by it — a «sem cobrança»
// saves at R$ 0,00 without any vigência. Name the block where it applies and keep
// the plain informational text for the visits that do not need a schedule.
const previewProblem = (problem, attendance) => {
  const message = parameterError(problem);
  return (problem?.payload?.error ?? problem?.message) === 'missing_rate_schedule' && attendance === 'BILLED'
    ? `${message} O lançamento não será salvo enquanto a data não tiver vigência.`
    : message;
};
// The same closed-month rule the API answers with, so the panel never reads as a second rule.
const ENTRIES_CLOSED = closedMonthMessage('alterar lançamentos');
const PARTS_CLOSED = closedMonthMessage('alterar peças ou fotos');

/** What submit says when the cost field does not read as an amount. The refused text is quoted back
 * because it stays in the field, so the operator sees which characters are the problem; a blank or
 * negative field keeps the plain range sentence, which already covers it. An amount that reads fine
 * but passes the limit says so, instead of pretending its format is wrong. The gate is "not empty and
 * not a negative", not "looks numeric": `1e3` has to be quoted too, or the refusal would not say
 * which value was not read. */
const COST_LIMIT = 'Informe um custo válido entre R$ 0 e R$ 1.000.000,00, com até dois centavos.';
const costRefusal = value => {
  const typed = String(value ?? '').trim();
  return typed && !/^[-−]/.test(typed) ? `O valor ${typed} não foi aceito como custo: informe reais com até duas casas decimais, por exemplo 1.234,56. ${COST_LIMIT}` : COST_LIMIT;
};
const costLimitRefusal = value => `O valor ${String(value ?? '').trim()} passa do limite de R$ 1.000.000,00. ${COST_LIMIT}`;

export function PreviewContext({ breakdown, status, preview, date, attendance, month, editingId }) {
  if (status === 'loading') return <p className="mt-2 text-muted">Atualizando contexto mensal…</p>;
  if (!breakdown) return <p className="mt-2 text-muted">Contexto mensal indisponível. Tente novamente.</p>;
  // Each modality measures the month with its own words: a fixed contract has a monthly fee and no
  // included-visit quota, so it must not borrow the retainer vocabulary or print a "1 de 0" ratio.
  const fixed = breakdown.modality === 'FIXED_MONTHLY';
  const retainer = breakdown.modality === 'RETAINER_WITH_INCLUDED_VISITS';
  // OBS-04: the context describes the month without the visit being saved. The API cannot know which
  // row is being edited, so the visit already stored is taken out here, using the same definitions
  // the API applies (included = counted as included, charged = billed and not included).
  const edited = editingId ? (breakdown.visits ?? []).find(visit => visit.id === editingId) : null;
  const includedUsed = Math.max(0, breakdown.includedUsed - (edited?.included ? 1 : 0));
  const charged = Math.max(0, breakdown.excessVisits - (edited && edited.attendance === 'BILLED' && !edited.included ? 1 : 0));
  const context = fixed
    ? `Contexto de ${month}, antes desta prévia: mensalidade fixa ${brl(breakdown.fixedFeeCents)}; visitas incluídas na mensalidade: ${includedUsed}; visitas extras: ${charged}.`
    : retainer
      ? `Contexto de ${month}, antes desta prévia: abono mensal ${brl(breakdown.retainerFeeCents)}; visitas incluídas utilizadas: ${includedUsed} de ${breakdown.includedVisits}; visitas excedentes: ${charged}.`
      : `Contexto de ${month}, antes desta prévia: sem abono mensal nem cota de visitas; visitas cobradas: ${charged}.`;
  return <div className="mt-2 leading-relaxed text-soft">
    <p>{context}</p>
    {date.slice(0, 7) !== month ? <p>A data da visita pertence a outro mês. Selecione esse mês para consultar sua posição e contexto.</p> : breakdown.modality === 'RETAINER_WITH_INCLUDED_VISITS' && attendance === 'BILLED' && (() => {
      // The visit being edited is already in the month, so it must not be counted as one more: the
      // positions this preview describes are the ones the month will have after saving.
      const position = (breakdown.visits ?? []).filter(visit => visit.attendance === 'BILLED' && visit.date <= date && (!editingId || visit.id !== editingId)).length + 1;
      return <p>{position}ª visita cobrada do mês: {preview.included ? 'incluída no abono' : `${Math.max(1, position - breakdown.includedVisits)}ª visita excedente`}. A posição considera a data e os lançamentos já registrados; inserir uma visita anterior pode alterar as seguintes.</p>;
    })()}
  </div>;
}

export default function Entries({ shared }) {
  const { clientId, contractId, month, clients, dataRevision } = shared;
  const [entries, setEntries] = useState(null);
  // Equipments belong to one client and are keyed by it: while the new list
  // loads, the previous client's machines are neither visible nor selectable
  // (auditoria final 17/12 — they stayed on screen for seconds).
  const [equipmentLoad, setEquipmentLoad] = useState({ clientId: '', items: [], status: 'loading' });
  const [holidayCalendar, setHolidayCalendar] = useState({ date: '', holidays: [], error: false });
  // The rows of the month read from the same calendar the form warns with: one read, both uses.
  const [visitCalendar, setVisitCalendar] = useState([]);
  const [form, setForm] = useState(() => blankFor(month));
  const [dateNotice, setDateNotice] = useState('');
  // The date a damaged segment edit returns to: it only follows accepted dates, so a misfocused
  // year never replaces the date the operator already had. Typing stays untouched until the
  // field is left, because a year is filled digit by digit (0002, 0020, 0202, 2026).
  const lastAcceptedDate = useRef(form.date);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [summaryLoad, setSummaryLoad] = useState(null);
  const scopeKey = JSON.stringify([contractId, month]);
  const currentSummary = summaryLoad?.key === scopeKey ? summaryLoad : null;
  const summary = currentSummary?.data ?? null;
  // OBS-06: the side form must refuse to fill a month that is no longer a draft, exactly like the
  // Editar and Excluir buttons do, instead of letting the operator write everything and fail at save.
  const [monthState, setMonthState] = useState(null);
  const [error, setError] = useErrorState();
  const save = useSaveAction();
  const busy = save.busy;
  // After a save the blank form is pristine: no hypothetical 08:00-17:00
  // preview is calculated until the operator touches the form again.
  // Reauditoria N2: changing only the date after saving revived that
  // preview, so only typing a start or end time clears this flag.
  const [pristine, setPristine] = useState(false);
  // Whether the operator picked the machines by hand. Until they do, a
  // client with exactly one machine has it preselected in a new visit,
  // exactly like the parts form already did (reauditoria 17/12, N4).
  const [equipmentTouched, setEquipmentTouched] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [selectedAttachments, setSelectedAttachments] = useState(null);
  useEffect(() => () => shared.setSupportEntry?.(null), [contractId, month]);
  const [revision, setRevision] = useState(0);
  const summaryStatus = currentSummary && currentSummary.revision === revision && currentSummary.entries === entries
    ? currentSummary.status : 'loading';
  const dialog = useDialog();
  const loadToken = useRef(0);
  // One idempotency key per draft, not per render: the payload below is
  // memoised by identity, and a fresh UUID on every rebuild would both
  // defeat the key's purpose and re-fire the preview effect (see the
  // effectiveEquipmentIds note). A new draft — new scope or a saved
  // visit — gets a new key.
  const draftUuid = useRef(null);
  if (draftUuid.current === null) draftUuid.current = crypto.randomUUID();
  const scopeRef = useRef({ contractId, month });
  scopeRef.current = { contractId, month };

  // A holiday, a part or a payment changes what the month is worth: re-price the visible rows in
  // place instead of waiting for the operator to leave and come back (R4-H02).
  const firstRevision = useRef(dataRevision);
  useEffect(() => {
    if (firstRevision.current === dataRevision) return;
    firstRevision.current = dataRevision;
    setRevision(value => value + 1);
  }, [dataRevision]);

  const scopeClientId = shared.contracts.find(contract => contract.id === contractId)?.clientId ?? '';
  const equipments = equipmentLoad.clientId === scopeClientId && equipmentLoad.status === 'ready' ? equipmentLoad.items : [];
  const equipmentsLoading = Boolean(contractId) && (equipmentLoad.clientId !== scopeClientId || equipmentLoad.status === 'loading');
  const equipmentsFailed = equipmentLoad.clientId === scopeClientId && equipmentLoad.status === 'error';
  const load = () => {
    if (scopeRef.current.contractId !== contractId || scopeRef.current.month !== month) return Promise.resolve();
    const token = ++loadToken.current;
    return api.entries(contractId, month).then(data => { if (token === loadToken.current) { setEntries(data); setRevision(value => value + 1); } }).catch(problem => { if (token === loadToken.current) setError(parameterError(problem)); });
  };
  useEffect(() => {
    let alive = true;
    draftUuid.current = crypto.randomUUID();
    if (!contractId || !month) {
      loadToken.current += 1;
      setEntries(null); setSummaryLoad(null); setEquipmentLoad({ clientId: '', items: [], status: 'loading' }); setError(''); save.setFeedback(null); setPristine(false);
      setSelectedEntry(null);
      setSelectedAttachments(null);
      setEditing(null); setEquipmentTouched(false);
      setDateNotice(''); setPreview(null); setPreviewError(''); setHolidayCalendar({ date: '', holidays: [], error: false });
      const fresh = blankFor(month); lastAcceptedDate.current = fresh.date; setForm(fresh);
      return () => { alive = false; loadToken.current += 1; };
    }
    setEntries(null); setError(''); save.setFeedback(null); setPristine(false); setEquipmentTouched(false);
    setSelectedEntry(null);
    setSelectedAttachments(null);
    setEditing(null);
    setDateNotice(''); setPreview(null); setPreviewError(''); setHolidayCalendar({ date: '', holidays: [], error: false });
    // Client, contract or month changed: the whole dependent draft goes, date and holiday warning
    // included. The date is only kept after saving or cancelling inside this same scope.
    const fresh = blankFor(month); lastAcceptedDate.current = fresh.date; setForm(fresh);
    load();
    const owner = shared.contracts.find(contract => contract.id === contractId)?.clientId ?? '';
    setEquipmentLoad({ clientId: owner, items: [], status: 'loading' });
    api.equipments(owner).then(data => { if (alive) setEquipmentLoad({ clientId: owner, items: data, status: 'ready' }); })
      .catch(() => { if (alive) setEquipmentLoad({ clientId: owner, items: [], status: 'error' }); });
    return () => { alive = false; loadToken.current += 1; };
  }, [clientId, contractId, month]);

  useEffect(() => {
    let active = true;
    if (!contractId || !month) return;
    // A pending refresh is not an error. Keep the last same-month modality,
    // but don't show potentially stale quota counts in the form preview.
    const requestScope = { key: scopeKey, entries, revision };
    setSummaryLoad(previous => ({ ...requestScope, status: 'loading', data: previous?.key === scopeKey ? previous.data : null }));
    api.summary(contractId, month)
      .then(data => { if (active) setSummaryLoad({ ...requestScope, status: 'ready', data }); })
      .catch(problem => {
        if (active) { setSummaryLoad({ ...requestScope, status: 'error', data: null }); setError(parameterError(problem)); }
      });
    return () => { active = false; };
  }, [scopeKey, contractId, month, entries, revision]);

  useEffect(() => {
    let active = true;
    setMonthState(null);
    if (contractId && month) api.closings(contractId)
      .then(rows => { if (active) setMonthState(rows.find(row => row.month === month)?.state ?? 'DRAFT'); })
      .catch(() => { if (active) setMonthState(null); });
    return () => { active = false; };
  }, [contractId, month, entries]);

  useEffect(() => {
    let active = true;
    if (contractId && form.date) {
      setHolidayCalendar({ date: form.date, holidays: [], error: false });
      api.holidays().then(holidays => { if (!Array.isArray(holidays)) throw new Error('invalid holiday calendar'); if (active) { setHolidayCalendar({ date: form.date, holidays, error: false }); setVisitCalendar(holidays); } })
        .catch(() => { if (active) setHolidayCalendar({ date: form.date, holidays: [], error: true }); });
    }
    return () => { active = false; };
  }, [contractId, form.date]);

  useEffect(() => { if (isAcceptedDate(form.date)) lastAcceptedDate.current = form.date; }, [form.date]);

  const holidaysByDate = holidayNames(visitCalendar);

  const calendarHoliday = holidayCalendar.date === form.date && holidayCalendar.holidays.find(holiday => holiday.date === form.date && holiday.enabled);
  const fixed = shared.contracts.find(contract => contract.id === contractId)?.contractType === 'FIXED_MONTHLY';
  // The month's modality names the preview vocabulary; the contract already knows it before the
  // summary answers, so a fixed contract never falls back to the retainer wording.
  const modality = fixed ? 'FIXED_MONTHLY' : summary?.breakdown?.modality;
  const monthClosed = Boolean(monthState) && monthState !== 'DRAFT';
  // The composition of the month total, from the summary this panel already
  // loads (approved study, variant c): painted only when that summary is
  // ready for exactly these rows, so no provisional figure is ever shown.
  const composition = summaryStatus === 'ready' ? monthComposition(summary) : null;
  // The machines the form will actually save (N4): an explicit choice wins;
  // until the operator makes one, a new visit with exactly one machine of
  // the client is preselected to it, as the parts form already derived.
  // Editing always reads the visit's own stored machines.
  // The derived list is memoised on purpose: the payload is memoised by
  // identity and the preview effect is keyed on it, so a fresh array on
  // every render (the single-machine branch built one inline) rebuilt the
  // payload each render — the effect then cleared the preview and asked
  // again ~every 300 ms, which read as a flicker on entering the module
  // and kept the preview from ever settling while typing a new visit
  // (auditoria post-#52: destello + H1). In editing the value was already
  // the stable form list, which is why the preview only failed in the
  // new-visit form with exactly one machine.
  const effectiveEquipmentIds = useMemo(() => (editing || equipmentTouched ? form.equipmentIds
    : equipments.length === 1 ? [equipments[0].id] : form.equipmentIds),
  [editing, equipmentTouched, form.equipmentIds, equipments]);
  const payload = useMemo(() => ({
    clientUuid: editing?.clientUuid ?? draftUuid.current, contractId, date: form.date, attendance: form.attendance,
    start: form.attendance === 'ABSENCE' ? undefined : form.start, end: form.attendance === 'ABSENCE' ? undefined : form.end,
    lunch: form.lunch, dinner: form.dinner, holiday: form.holiday, note: form.note || undefined,
    equipmentIds: effectiveEquipmentIds,
    ...(fixed && form.chargeTreatment ? { chargeTreatment: form.chargeTreatment } : {}),
    materials: (editing?.materials ?? []).map(material => ({ description: material.description, quantity: material.quantity, ...(material.unitPriceCents != null ? { unitPriceCents: material.unitPriceCents } : {}) }))
  }), [form, contractId, editing, fixed, effectiveEquipmentIds]);

  useEffect(() => {
    // A date the guard would refuse is not calculated: the preview never answers for a date the
    // form cannot keep, and it returns as soon as the operator's date is accepted again.
    if (pristine || !contractId || !isAcceptedDate(form.date)) { setPreview(null); setPreviewError(''); return; }
    // B4 (auditoria 2026-12): on a fixed-monthly contract the preview waits for the
    // charge treatment. Asking without it only bought the API's
    // charge_treatment_required refusal, painted as an error beside a form the
    // operator has not finished; the save keeps its own inline demand below.
    if (fixed && !form.chargeTreatment) { setPreview(null); setPreviewError(''); return; }
    // An absence is always zero, so its preview needs no round trip and no clock window.
    if (form.attendance === 'ABSENCE') { setPreview(absencePreview); setPreviewError(''); return; }
    if (!form.start || !form.end) { setPreview(null); setPreviewError(''); return; }
    let active = true;
    setPreview(null); setPreviewError('');
    const timer = setTimeout(() => { api.createPreview(payload).then(data => { if (active) setPreview(data); }).catch(problem => { if (active) { setPreview(null); setPreviewError(previewProblem(problem, payload.attendance)); } }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [payload, contractId, pristine]);

  async function submit(event) {
    event.preventDefault();
    if (save.inFlight.current) return;
    const settled = settleDateInput(form.date, lastAcceptedDate.current, editing?.date);
    if (settled.notice) {
      setForm(previous => ({ ...previous, date: settled.value }));
      setDateNotice(settled.notice);
      return;
    }
    if (!form.date) { save.setFeedback({ kind: 'danger', message: 'Informe a data do atendimento em DD/MM/AAAA antes de salvar.' }); return; }
    if (form.attendance !== 'ABSENCE' && (!form.start || !form.end)) {
      save.setFeedback({ kind: 'danger', message: `Informe ${!form.start && !form.end ? 'o início e o fim' : !form.start ? 'o início' : 'o fim'} do atendimento em HH:MM, de 00:00 a 23:59. O lançamento não foi salvo.` });
      return;
    }
    if (fixed && !form.chargeTreatment) { save.setFeedback({ kind: 'danger', message: 'Selecione se o atendimento está incluído na mensalidade ou é extra.' }); return; }
    // The equal window is refused here, before anything is sent, in the same words the API
    // answers with (auditoria 2026-12, B9): the operator corrects the end time in place
    // instead of reading the refusal after a round trip.
    const equalRefusal = equalWindowRefusal(form);
    if (equalRefusal) { save.setFeedback({ kind: 'danger', message: `${equalRefusal} O lançamento não foi salvo.` }); return; }
    // UI-only guard, proposed threshold: a gross window over twelve hours is confirmed by name
    // before anything is sent; cancelling sends nothing (auditoria 17/12, H6).
    const longVisit = longVisitConfirmation(form, editing);
    if (longVisit && !await dialog.confirm(longVisit, 'Atendimento longo')) return;
    // B5 (auditoria 2026-12): a future date is confirmed by name, like the long
    // visit; cancelling sends nothing and the API keeps accepting the date.
    const futureVisit = futureVisitConfirmation(form, editing);
    if (futureVisit && !await dialog.confirm(futureVisit, 'Data no futuro')) return;
    const startedScope = `${contractId}:${month}`;
    const wasEditing = Boolean(editing);
    const savedDate = form.date;
    setError('');
    await save.run(async () => {
      const saved = editing ? await api.updateEntry(editing.id, payload) : await api.createEntry(payload);
      // The save response carries the amount calculated inside the write, so the saved row is
      // seeded with its final value before the list reloads and never passes through the
      // placeholder while its own recalculation is still on its way (1712J-H1).
      seedEntryAmount(saved?.id ?? editing?.id, saved?.amountCents);
      if (`${scopeRef.current.contractId}:${scopeRef.current.month}` !== startedScope) return '';
      setEditing(null);
      setDateNotice('');
      // After saving, the form is a clean new visit and stays pristine:
      // the preview only returns when the operator types a start or end
      // time for the next visit (N2). The saved visit keeps its own values
      // in the list; editing it again loads them back, checkboxes included.
      setForm({ ...blank, date: savedDate });
      setEquipmentTouched(false);
      setPristine(true);
      // The saved visit keeps its key; the clean form is a new draft.
      draftUuid.current = crypto.randomUUID();
      setPreview(null); setPreviewError('');
      await load();
      shared.refreshData?.();
      return wasEditing ? `Lançamento de ${dateBR(savedDate)} atualizado.` : `Lançamento de ${dateBR(savedDate)} salvo.`;
    }, problem => (problem?.payload?.error ?? problem?.message) === 'missing_rate_schedule'
      ? `O lançamento não foi salvo. ${parameterError(problem)}`
      : parameterError(problem));
  }

  function update(key, value) { if (key === 'start' || key === 'end') setPristine(false); setForm(previous => ({ ...previous, [key]: value })); }

  function updateDate(value) {
    setDateNotice('');
    update('date', value);
  }

  function settleDate() {
    const settled = settleDateInput(form.date, lastAcceptedDate.current, editing?.date);
    setDateNotice(settled.notice);
    if (settled.notice) setForm(previous => ({ ...previous, date: settled.value }));
  }

  async function canChangeEntry(entry) {
    const startedContract = contractId;
    const entryMonth = entry.date.slice(0, 7);
    try {
      const rows = await api.closings(startedContract);
      if (scopeRef.current.contractId !== startedContract || scopeRef.current.month !== month) return false;
      const closing = rows.find(row => row.month === entryMonth);
      if (closing && closing.state !== 'DRAFT') {
        setError(ENTRIES_CLOSED);
        return false;
      }
      return true;
    } catch {
      if (scopeRef.current.contractId === startedContract && scopeRef.current.month === month) setError('Não foi possível verificar a situação do mês. Atualize a página para tentar novamente.');
      return false;
    }
  }

  async function startEdit(entry) {
    if (!entry || !await canChangeEntry(entry)) return;
    setEditing(entry);
    setPristine(false);
    setEquipmentTouched(true);
    // The stored date is the reference the edit returns to, even if it predates the accepted
    // window: the form never replaces a date the record already has.
    lastAcceptedDate.current = entry.date;
    setForm({
      date: entry.date,
      start: entry.start ?? blank.start,
      end: entry.end ?? blank.end,
      attendance: entry.attendance,
      lunch: entry.lunch,
      dinner: entry.dinner,
      holiday: entry.holiday,
      note: entry.note ?? '',
      equipmentIds: entry.equipmentIds ?? [],
      chargeTreatment: entry.chargeTreatment ?? ''
    });
  }

  function cancelEdit() {
    setEditing(null);
    setDateNotice('');
    setForm({ ...blank, date: form.date });
    setEquipmentTouched(false);
    setPreview(null); setPreviewError('');
  }

  async function removeEntry(entry) {
    if (!await canChangeEntry(entry)) return;
    // The month summary already names this visit's parts, so the block is said before asking
    // instead of after a confirmation the server would refuse (auditoria 17/12, §6).
    const linkedParts = (summary?.parts ?? []).filter(part => part.entryId === entry.id).length;
    if (linkedParts) {
      await dialog.notify(`Não é possível excluir este lançamento: há ${linkedParts} peça(s) vinculada(s). Exclua as peças primeiro (botão Peças) e tente novamente.`, 'Lançamento com peças vinculadas');
      return;
    }
    // Attachments are managed in Android only: deleting the visit from the web would cascade
    // and silently remove evidence the web cannot restore or manage, so it is refused here.
    const linkedAttachments = entry.attachments?.length ?? 0;
    if (linkedAttachments) {
      await dialog.notify(`Não é possível excluir este lançamento pela web: há ${linkedAttachments} anexo(s) vinculado(s). Exclua os anexos no aplicativo Android e tente novamente.`, 'Lançamento com anexos');
      return;
    }
    if (!await dialog.confirm(`Excluir o lançamento de ${dateBR(entry.date)}?`, 'Excluir lançamento')) return;
    setError('');
    try {
      await api.deleteEntry(entry.id);
      if (editing?.id === entry.id) cancelEdit();
      await load();
      shared.refreshData?.();
    } catch (problem) { setError(parameterError(problem)); }
  }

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
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold" data-support-target={editing ? undefined : "entries-new"}>{editing ? 'Editar atendimento' : 'Novo atendimento'} · {clientName}</h2>
          {monthClosed && <p className="mb-3 inline-message inline-message--warn" role="status">{ENTRIES_CLOSED}</p>}
          {/* R2 (verificación 27/12/2026, residual de B4): no native `required`
              in this form — browser validation intercepted the submit before
              the guards in submit() could speak, hiding their inline messages
              (treatment, date, start/end) behind the native bubble. The
              guards are the only validation here. */}
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
            <fieldset className="contents" disabled={monthClosed || !month}>
            {/* Santa Clara H12: Data and Tipo share the first row, Início and Fim the second,
                each field sized to its content (field-date/field-time); the date notice keeps
                its full-width line under the first row. */}
            <BrDateField id="entry-date" label="Data" required={false} value={form.date} onChange={updateDate} onBlur={settleDate} labelClassName="text-xs text-muted field-stack" inputClassName="field mt-1 tabular field-date" />
            <label className="text-xs text-muted field-stack">Tipo<select className="field mt-1" value={form.attendance} onChange={event => update('attendance', event.target.value)}>
              <option value="BILLED">Cobrado</option><option value="UNBILLED_SERVICE">Sem cobrança</option><option value="ABSENCE">Ausência</option>
            </select></label>
            <div className="sm:col-span-2 inline-message inline-message--warn" role="status" aria-live="polite">{dateNotice || (calendarHoliday ? `Este dia é feriado: ${calendarHoliday.name}.` : holidayCalendar.date === form.date && holidayCalendar.error ? 'Não foi possível consultar o calendário de feriados.' : '')}</div>
            {fixed && <label className="text-xs text-muted sm:col-span-2">Tratamento da cobrança<select className="field mt-1" value={form.chargeTreatment} onChange={event => update('chargeTreatment', event.target.value)}><option value="" disabled hidden>Selecione</option><option value="INCLUDED">Incluído na mensalidade</option><option value="EXTRA">Extra</option></select></label>}
            {form.attendance !== 'ABSENCE' && <>
              <BrTimeField label="Início" required={false} value={form.start} onChange={next => update('start', next)} labelClassName="text-xs text-muted field-stack" inputClassName="field mt-1 tabular field-time" />
              <BrTimeField label="Fim" required={false} value={form.end} onChange={next => update('end', next)} labelClassName="text-xs text-muted field-stack" inputClassName="field mt-1 tabular field-time" />
            </>}
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs text-muted">Pausas e feriado</legend>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.lunch} onChange={event => update('lunch', event.target.checked)} /> Almoço (1h)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.dinner} onChange={event => update('dinner', event.target.checked)} /> Janta (1h)</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.holiday} onChange={event => update('holiday', event.target.checked)} /> Feriado</label>
              </div>
            </fieldset>
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-xs text-muted">Equipamentos</legend>
              <div className="flex flex-wrap gap-3 text-xs">
                {equipments.map(equipment => (
                  <label key={equipment.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={effectiveEquipmentIds.includes(equipment.id)} onChange={event => { setEquipmentTouched(true); update('equipmentIds', event.target.checked ? [...effectiveEquipmentIds, equipment.id] : effectiveEquipmentIds.filter(id => id !== equipment.id)); }} />
                    {equipment.name}
                  </label>
                ))}
                {equipmentsLoading && <span className="text-muted" role="status">Carregando equipamentos deste cliente…</span>}
                {equipmentsFailed && <span className="text-muted" role="status">Não foi possível carregar os equipamentos deste cliente. Troque de cliente e volte, ou recarregue a página.</span>}
                {!equipmentsLoading && !equipmentsFailed && equipments.length === 0 && <span className="text-muted">Nenhum equipamento cadastrado.</span>}
              </div>
            </fieldset>
            <label className="text-xs text-muted sm:col-span-2">Observação<textarea className="field mt-1" rows={2} maxLength={2000} value={form.note} onChange={event => update('note', event.target.value)} /></label>
            <div className="flex flex-wrap items-end justify-end gap-2 sm:col-span-2">{editing && <button data-support-target="entries-cancel" className="btn" type="button" onClick={cancelEdit} disabled={busy}>Cancelar edição</button>}<button className="btn btn-primary" data-support-target="entries-save" type="submit" disabled={busy || monthClosed}><BusyLabel busy={busy} busyText="Salvando…">{editing ? 'Salvar alterações' : 'Salvar lançamento'}</BusyLabel></button></div>
            </fieldset>
          </form>
          <SaveFeedback feedback={save.feedback} />
          {previewError && <p className="mt-4 inline-message inline-message--warn" role="status">{previewError}
            {/* OBS-03: a refused preview for another month must also say the date is not in this month. */}
            {form.date.slice(0, 7) !== month && /^\d{4}-\d{2}-\d{2}$/.test(form.date) && <> A data {dateBR(form.date)} pertence a outro mês ({monthLabel(form.date.slice(0, 7))}). Selecione esse mês para calcular a prévia.</>}
          </p>}
          {preview && (
            <div className="mt-4 rounded-lg border border-line-strong bg-card-deep p-3 text-xs" aria-live="polite">
              <p className="mb-1 font-semibold text-soft">Como este total foi calculado — prévia da visita</p>
              <PreviewContext breakdown={summary?.breakdown} status={summaryStatus} preview={preview} date={form.date} attendance={form.attendance} month={month} editingId={editing?.id} />
              {form.attendance === 'ABSENCE'
                ? <p className="text-soft">Ausência em {dateBR(form.date)}: sem horários de início e fim, fora das visitas do mês e sem cobrança.</p>
                : <VisitCalculation modality={modality} visit={{ ...preview, date: form.date, start: form.start, end: form.end, attendance: form.attendance, holidays: visitCalendar }} />}
              <p className="tabular text-muted">Normal {hours(preview.normalMinutes)} · Extra {hours(preview.extraMinutes)} · Especial {hours(preview.specialMinutes)} · Total {hours(preview.totalMinutes)}</p>
              <p className="tabular mt-1 text-base font-semibold text-success">{brl(preview.amountCents)}</p>
            </div>
          )}
        </div>
        <div className="panel min-w-0 overflow-hidden">
          <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Lançamentos de {month}</h2>
          {!month ? <div className="p-4"><Empty>Informe um mês válido para consultar os lançamentos.</Empty></div> : !entries && <div className="p-4"><Loading /></div>}
          {entries && entries.length === 0 && <div className="p-4"><Empty>Nenhum lançamento neste mês.</Empty></div>}
          {entries && entries.length > 0 && (
            <>
            <div className="overflow-x-auto">
              <table className="table entries-table">
                <thead><tr><th>Data e máquina</th><th>Tipo</th><th>Horário</th><th className="num">Valor</th><th className="actions-head">Ações</th></tr></thead>
                <tbody>
                  {entries.map(entry => (
                    <Fragment key={`${entry.id}:${entry.date}:${entry.start}:${entry.end}:${entry.attendance}:${entry.lunch}:${entry.dinner}:${entry.holiday}`}>
                    <tr data-support-active-row={selectedEntry===entry.id?'true':undefined}>
                      <td data-label="Data e máquina"><span className="tabular entry-date">{dateBR(entry.date)}</span><span className="entry-equipment-names">{entry.equipmentIds?.length ? entry.equipmentIds.map(id => equipments.find(item => item.id === id)?.name ?? id.slice(0, 8)).join(', ') : 'Sem máquina vinculada'}</span></td>
                      <td data-label="Tipo">{entry.attendance === 'BILLED' ? 'Cobrado' : entry.attendance === 'ABSENCE' ? 'Ausência' : 'Sem cobrança'}</td>
                      <td data-label="Horário" className="tabular entry-window">{entry.start && entry.end ? `${entry.start}–${entry.end}` : '—'}{entry.start && entry.end && <EntryDays date={entry.date} start={entry.start} end={entry.end} holidays={holidaysByDate} />}</td>
                      <td data-label="Valor" className="num"><EntryAmount id={entry.id} refreshKey={revision} includedHint={fixed && entry.attendance === 'BILLED' && entry.chargeTreatment === 'INCLUDED'} /><EntryPartsLine summary={summaryStatus === 'ready' ? summary : null} entryId={entry.id} /></td>
                      <td data-label="Ações" className="actions-cell"><div className="actions-row">{Boolean(entry.attachments?.length) && <button data-support-target="entries-attachments" className="btn text-xs" type="button" onClick={() => { const selected = selectedAttachments === entry.id ? null : entry.id; setSelectedAttachments(selected); if (selected) { setSelectedEntry(null); shared.setSupportEntry?.(null); } }} aria-expanded={selectedAttachments === entry.id} aria-label={selectedAttachments === entry.id ? `Fechar anexos do lançamento de ${dateBR(entry.date)}` : `Anexos do lançamento de ${dateBR(entry.date)} (${entry.attachments.length})`}>{selectedAttachments === entry.id ? 'Fechar anexos' : `Anexos (${entry.attachments.length})`}</button>}<button data-support-target={selectedEntry===entry.id?'entries-close-parts':'entries-parts'} className="btn text-xs" type="button" onClick={() => { const selected = selectedEntry === entry.id ? null : entry.id; setSelectedEntry(selected); if (selected) setSelectedAttachments(null); shared.setSupportEntry?.(selected); }} aria-expanded={selectedEntry === entry.id}>{selectedEntry === entry.id ? 'Fechar peças' : 'Peças'}</button><button data-support-target="entries-edit" className="btn text-xs" type="button" onClick={() => { shared.setSupportEntry?.(entry.id); startEdit(entry); }} aria-label={`Editar lançamento de ${dateBR(entry.date)}`}>Editar</button><button data-support-target="entries-remove" className="icon-btn" type="button" onClick={() => removeEntry(entry)} aria-label={`Excluir lançamento de ${dateBR(entry.date)}`} title="Excluir lançamento">✕</button></div></td>
                    </tr>
                    {selectedEntry === entry.id && <tr className="entries-parts-row"><td colSpan={5}><PartsPanel key={`${contractId}:${month}:${selectedEntry}`} entry={entry} equipments={equipments} contractId={contractId} month={month} onChanged={() => { load(); shared.refreshData?.(); }} reportIssue={shared.recordSupportIssue} onEditEntry={() => startEdit(entry)} /></td></tr>}
                    {selectedAttachments === entry.id && <tr className="entries-parts-row entry-attachments-row"><td colSpan={5}><EntryAttachmentsPanel key={`${contractId}:${month}:${selectedAttachments}`} entry={entry} /></td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {composition && (
              <div className="entries-total-strip">
                <span>{composition.segments.map((segment, index) => (
                  <Fragment key={segment.label}>{index > 0 && ' · '}{segment.label} <strong className="tabular">{brl(segment.cents)}</strong></Fragment>
                ))}</span>
                <span className="entries-total-total">Total do mês <strong className="tabular">{brl(composition.totalCents)}</strong></span>
              </div>
            )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function EntryDays({ date, start, end, holidays }) {
  // One visit, one row: the second line only exposes the calendar-day division of the same window.
  const days = visitDays(date, start, end);
  if (days.length < 2) return null;
  return <span className="entry-days mt-0.5 block whitespace-normal text-xs text-muted">Por dia: {visitDaysReading(days, holidays)}</span>;
}

/** The composition of the month total, from the summary the panel already loads: the same rule
 * as the Android hero (approved study, variant c). A row's amount is time only and its parts
 * live in the summary, so the rows alone cannot explain the total; this line exists only when
 * there is something to explain — parts in the month, or the contract's fee — and no figure is
 * ever summed locally from the visible rows: Total = fee + visits + parts, from the summary. */
export function monthComposition(summary) {
  if (!summary?.totals) return null;
  const totalCents = summary.totals.amountCents ?? 0;
  const partsCents = summary.partsTotalCents ?? 0;
  const breakdown = summary.breakdown ?? {};
  const feeLabel = breakdown.fixedFeeCents != null ? 'Mensalidade' : breakdown.retainerFeeCents != null ? 'Abono' : null;
  const feeCents = breakdown.fixedFeeCents ?? breakdown.retainerFeeCents ?? 0;
  if (partsCents <= 0 && feeCents <= 0) return null;
  const visitsCents = totalCents - partsCents - feeCents;
  const segments = [];
  if (feeLabel && feeCents > 0) segments.push({ label: feeLabel, cents: feeCents });
  if (visitsCents > 0) segments.push({ label: 'Visitas', cents: visitsCents });
  if (partsCents > 0) segments.push({ label: 'Peças', cents: partsCents });
  return { segments, totalCents };
}

/** One visit's parts total in the month summary (0 when it carries none). */
export function entryPartsCents(summary, entryId) {
  return (summary?.parts ?? [])
    .filter(part => part.entryId === entryId)
    .reduce((sum, part) => sum + (part.costCents ?? 0), 0);
}

/** The "+ peças" line under a row's amount: the visit's parts ride in the month
 * total, not in its own amount, so their share is named right on the row. */
export function EntryPartsLine({ summary, entryId }) {
  const cents = entryPartsCents(summary, entryId);
  if (cents <= 0) return null;
  return <span className="entry-parts-line">+ peças {brl(cents)}</span>;
}

// R4-H02: a holiday toggle refreshes the whole month, and a refreshed row used to come back as a
// fresh component showing "…" while its amount was recalculated. The last amount each entry showed
// survives the remount, so the operator keeps reading a value instead of dots.
// 1712J-H1: the remount also stamped that value as «atualizando» for as long as the row's own
// recalculation took — and after a save every row recalculates at once, so on a busy server the
// marker (and the dots on the just-saved row, which had no known amount yet) lasted seconds. A
// row that already has a value now reconciles in the background: the number stays as it is, with
// no dots and no marker, and simply changes if the server answers with a different one. The saved
// row does not wait for that round trip at all: the save response carries the amount the backend
// calculated inside the write transaction, and the form seeds it through seedEntryAmount.
const knownAmounts = new Map();

export function seedEntryAmount(id, amountCents) {
  if (id == null || amountCents == null) return;
  knownAmounts.set(id, amountCents);
  if (knownAmounts.size > 500) knownAmounts.delete(knownAmounts.keys().next().value);
}

export function EntryAmount({ id, refreshKey, includedHint = false }) {
  const [state, setState] = useState(() => knownAmounts.has(id)
    ? { status: 'ready', amount: knownAmounts.get(id), included: includedHint === true, message: '' }
    : { status: 'loading', amount: null, included: includedHint === true, message: '' });
  const request = useRef(0);
  const load = () => {
    const current = ++request.current;
    // A recalculation never blanks or flags an amount the operator is reading: the last known
    // value stays on screen as-is until the server answers or explains why it could not.
    setState(previous => previous.amount == null
      ? { status: 'loading', amount: null, included: previous.included, message: '' }
      : { status: 'ready', amount: previous.amount, included: previous.included, message: '' });
    api.calculation(id)
      .then(data => {
        if (current !== request.current) return;
        seedEntryAmount(id, data.amountCents);
        setState({ status: 'ready', amount: data.amountCents, included: data.included === true, message: '' });
      })
      .catch(problem => { if (current === request.current) setState(previous => ({ status: 'error', amount: previous.amount, included: previous.included, message: parameterError(problem) })); });
  };
  useEffect(() => { load(); return () => { request.current += 1; }; }, [id, refreshKey]);
  if (state.status === 'error') return <span className="entry-amount">
    {state.included
      ? <span className="text-muted">Incluído</span>
      : state.amount != null && <span className="tabular">{brl(state.amount)}</span>}
    <button data-support-target="entries-recalculate" type="button" className="entry-amount-error" onClick={load} title={state.message} aria-label={`Recalcular o valor deste lançamento: ${state.message}`}>Erro · recalcular</button>
    <span role="alert" className="mt-0.5 whitespace-normal inline-message inline-message--danger">{state.message}</span>
  </span>;
  // Santa Clara (29/12): a visit covered by the monthly fee or the retainer quota calculates
  // R$ 0,00, which read as a free visit. Name the coverage instead of the zero.
  if (state.included) return <span className="text-muted">Incluído</span>;
  return <span className="tabular">
    {state.amount == null ? '…' : brl(state.amount)}
  </span>;
}

function EntryAttachmentsPanel({ entry }) {
  const panelRef = useRef(null);
  useEffect(() => { panelRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [entry.id]);
  const attachments = entry.attachments ?? [];
  return <section ref={panelRef} className="parts-panel entry-attachments-panel" aria-label={`Anexos do lançamento de ${dateBR(entry.date)}`}>
    <header className="parts-panel-head"><h3 className="font-semibold">Anexos · {dateBR(entry.date)}</h3><span className="text-xs text-muted">{attachments.length} anexo(s)</span></header>
    <p className="entry-attachments-note">Somente leitura. Os anexos são enviados e gerenciados pelo aplicativo Android; aqui você só consulta e baixa as imagens.</p>
    {attachments.length === 0 ? <p className="mt-2 text-xs">Nenhum anexo neste lançamento.</p> : <ul className="photo-grid entry-attachments-grid">
      {attachments.map((attachment, index) => <li key={attachment.id} className="photo-item">
        <EntryAttachmentThumbnail entryId={entry.id} attachment={attachment} label={`Anexo ${index + 1}`} />
      </li>)}
    </ul>}
  </section>;
}

function EntryAttachmentThumbnail({ entryId, attachment, label, previewTimeoutMs }) {
  const [url, setUrl] = useState('');
  const [thumb, setThumb] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true, objectUrl;
    setError(false); setUrl(''); setThumb('');
    api.entryAttachment(entryId, attachment.id).then(response => response.blob()).then(async blob => {
      if (!active) return;
      const declared = String(blob.type || attachment.contentType || '');
      if (declared && !declared.startsWith('image/')) throw new Error('not_an_image');
      const preview = await buildPhotoPreview(blob, { timeoutMs: previewTimeoutMs });
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setThumb(preview);
      setUrl(objectUrl);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [entryId, attachment.id, attachment.contentType, attempt, previewTimeoutMs]);
  if (error) return <span className="photo-thumb-placeholder" role="status">Não foi possível carregar o anexo. <button data-support-target="entries-retry-photo" type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></span>;
  const downloadName = attachment.filename || `${attachment.id}${attachment.contentType === 'image/png' ? '.png' : '.jpg'}`;
  return <PhotoViewer label={label} url={url} thumbnailUrl={thumb} thumbnailClassName="photo-thumb" triggerClassName="photo-trigger" placeholderClassName="photo-thumb-placeholder" downloadName={downloadName} />;
}

export function PartsPanel({ entry, equipments, contractId, month, onChanged, onEditEntry, reportIssue }) {
  const [parts, setParts] = useState(null);
  const [writable, setWritable] = useState(false);
  const [checkingClosing, setCheckingClosing] = useState(true);
  const [closingMessage, setClosingMessage] = useState('Verificando a situação do mês…');
  const [error, setError] = useState('');
  const partSave = useSaveAction();
  const busy = partSave.busy;
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', cost: '', notes: '', equipmentId: '' });
  const dialog = useDialog();
  const panelRef = useRef(null);
  // The panel opens under its own row and is brought into view: below a long
  // table it used to look like the button had done nothing (auditoria final).
  useEffect(() => { panelRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [entry.id]);
  const machines = equipments.filter(item => (entry.equipmentIds ?? []).includes(item.id));
  // The machine the form will actually save. An explicit choice that is still linked to this
  // visit wins; otherwise a new part with exactly one linked machine is preselected to it, so
  // linking the only machine (even while this panel stays open, or before the equipment list
  // arrives) never forces selecting it again and the first attempt already adds the part.
  // Deriving it instead of storing it keeps it honest when the linked set changes: becoming
  // several machines drops back to an explicit choice, and a stale choice is never submitted.
  // Editing is the exception: a part whose machine was unlinked is not silently reassigned to
  // the sole remaining machine, it waits for an explicit choice like several machines do.
  const selectedMachineId = machines.some(item => item.id === form.equipmentId)
    ? form.equipmentId
    : !editing && machines.length === 1 ? machines[0].id : '';
  const reload = async () => setParts(await api.parts(entry.id));
  useEffect(() => {
    let active = true;
    // A different visit never inherits this form: the caller already remounts the panel per
    // visit, and resetting here keeps that true even if the panel is ever reused in place, so
    // neither an edit in progress nor a machine choice can leak into the next visit.
    setEditing(null);
    setForm({ name: '', cost: '', notes: '', equipmentId: '' });
    setParts(null);
    setError(''); partSave.setFeedback(null);
    setWritable(false);
    setCheckingClosing(true);
    setClosingMessage('Verificando a situação do mês…');
    api.parts(entry.id).then(data => { if (active) setParts(data); }).catch(problem => { if (active) setError(parameterError(problem)); });
    api.closings(contractId).then(rows => {
      if (!active) return;
      const closing = rows.find(row => row.month === month);
      const allowed = !closing || closing.state === 'DRAFT';
      setWritable(allowed);
      setClosingMessage(allowed ? '' : PARTS_CLOSED);
    }).catch(() => { if (active) setClosingMessage('Não foi possível verificar a situação do mês. Atualize a página para tentar novamente.'); })
      .finally(() => { if (active) setCheckingClosing(false); });
    return () => { active = false; };
  }, [entry.id, contractId, month]);
  const reset = () => { setEditing(null); setForm({ name: '', cost: '', notes: '', equipmentId: '' }); };
  // H21: the edit field reads in the same pt-BR format the card shows, and what the operator types
  // is regrouped as they type. The submitted value is still integer cents from the same strict
  // reading, so the API receives exactly the amount that was always sent. The field itself is the
  // panel's one money field (BrMoneyField), which also keeps the caret over the digits being edited.
  async function mutate(action, successMessage) {
    // Never a silent no-op (auditoria final 17/12): a part either saves, or
    // the panel says exactly what blocks it.
    if (partSave.inFlight.current) return;
    if (!writable) { setError(closingMessage || 'Este mês não permite alterar peças agora. Confira a situação em Fechamento.'); return; }
    setError('');
    await partSave.run(async () => {
      await action();
      try { await reload(); await onChanged(); }
      catch { return `${successMessage ?? 'Alteração salva.'} A lista não foi atualizada agora; recarregue a página para conferir.`; }
      return successMessage ?? '';
    }, problem => {
      if ((problem?.payload?.error ?? problem?.message) === 'closing_closed') { setWritable(false); setClosingMessage(PARTS_CLOSED); }
      // H18: the API already answers a duplicate with the exact sentence the operator needs.
      return problem?.payload?.message ?? parameterError(problem);
    });
  }
  async function save(event) {
    event.preventDefault();
    // A partially typed amount is settled before it is read, so "1.234,5" becomes "1.234,50".
    // Anything that is not a well-formed pt-BR amount is left exactly as typed and refused below,
    // so a malformed "1,2,3" is never regrouped into another amount.
    const costText = settleCostInput(form.cost);
    if (costText !== form.cost) setForm(previous => ({ ...previous, cost: costText }));
    const costCents = parseBrlCents(costText);
    const refusal = costCents === null ? costRefusal(costText) : costCents > 100000000 ? costLimitRefusal(costText) : '';
    if (refusal) { setError(refusal); return; }
    const body = { equipmentId: selectedMachineId, name: form.name.trim(), costCents, notes: form.notes };
    if (!body.name || !machines.some(item => item.id === body.equipmentId)) { setError('Informe o nome e selecione uma máquina deste lançamento.'); return; }
    await mutate(async () => { if (editing) await api.updatePart(editing, body); else await api.createPart({ ...body, entryId: entry.id }); reset(); }, editing ? 'Peça atualizada.' : 'Peça adicionada.');
  }
  async function remove(part) {
    if (await dialog.confirm(`Excluir a peça ${part.name} e suas fotos?`, 'Excluir peça')) await mutate(() => api.deletePart(part.id), 'Peça excluída.');
  }
  return <section ref={panelRef} className="parts-panel" aria-label={`Peças do lançamento de ${dateBR(entry.date)}`}>
    <header className="parts-panel-head"><h3 className="font-semibold">Peças · {dateBR(entry.date)}</h3><span className="text-xs text-muted">{parts ? `${parts.length} peça(s)` : ''}</span></header>
    {closingMessage && <p role="status" className="my-2 inline-message inline-message--info">{closingMessage}</p>}
    {error && <div className="my-2 inline-message inline-message--danger" role="alert"><p>{error}</p>{!parts && <button data-support-explain="global-retry" type="button" className="btn mt-2 text-xs" onClick={() => { setError(''); reload().catch(problem => setError(parameterError(problem))); }}>Tentar carregar as peças novamente</button>}</div>}
    <SaveFeedback feedback={partSave.feedback} className="my-2" />
    {!parts && !error && <Loading label="Carregando peças…" />}
    {parts?.length === 0 && <p className="my-2 text-xs">Nenhuma peça neste lançamento.</p>}
    {parts?.map(part => <article key={part.id} className="part-card">
      <div className="part-card-head">
        <div className="min-w-0">
          <p className="part-card-title">{part.name}</p>
          <p className="part-card-meta">{brl(part.costCents)} · {equipments.find(item => item.id === part.equipmentId)?.name ?? 'Máquina indisponível'} · {part.photos} foto(s)</p>
          {part.notes && <p className="part-card-note">{part.notes}</p>}
        </div>
        <div className="actions-row">
          <button data-support-target="entries-edit-part" type="button" className="btn text-xs" disabled={!writable || busy} onClick={() => { setEditing(part.id); setForm({ name: part.name, cost: brlInput(part.costCents), notes: part.notes ?? '', equipmentId: part.equipmentId }); }}>Editar peça</button>
          <button data-support-target="entries-remove-part" type="button" className="btn btn-danger text-xs" disabled={!writable || busy} onClick={() => remove(part)}>Excluir peça</button>
        </div>
      </div>
      <PartPhotos partId={part.id} partName={part.name} writable={writable} busy={busy} mutate={mutate} reportIssue={reportIssue} />
    </article>)}
    <form onSubmit={save} className="mt-3 grid gap-2" aria-label={editing ? 'Editar peça' : 'Adicionar peça'}>
      <h4>{editing ? 'Editar peça' : 'Adicionar peça'}</h4>
      {!machines.length && <div className="parts-need-machine">
        <p>Associe uma máquina ao lançamento antes de adicionar peças.</p>
        <button data-support-target="entries-link-machine" type="button" className="btn text-xs" onClick={onEditEntry}>Editar lançamento e associar máquina</button>
      </div>}
      <label>Nome<input className="field" required maxLength={200} value={form.name} disabled={!writable || busy} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <label>Custo (R$)<BrMoneyField className="field" required value={form.cost} disabled={!writable || busy} onChange={text => setForm(current => ({ ...current, cost: text }))} /></label>
      {!checkingClosing && <label>Máquina<select className="field parts-machine-select" required value={selectedMachineId} disabled={!writable || busy || !machines.length} onChange={event => setForm(current => ({ ...current, equipmentId: event.target.value }))}><option value="" disabled hidden>Selecione</option>{machines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      {machines.length > 0 && equipments.length > machines.length && <div className="parts-need-machine">
        <p>A lista mostra apenas as máquinas vinculadas a este lançamento. Para usar outra máquina do cliente, edite o lançamento e vincule-a antes de adicionar a peça.</p>
        <button data-support-target="entries-link-machine" type="button" className="btn text-xs" onClick={onEditEntry}>Editar lançamento e associar máquina</button>
      </div>}
      <label>Observações<textarea className="field" maxLength={2000} value={form.notes} disabled={!writable || busy} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="flex gap-2"><button data-support-target={editing?'entries-save-part':'entries-add-part'} type="submit" className="btn btn-primary" disabled={!writable || busy || !machines.length}><BusyLabel busy={busy} busyText="Salvando peça…">{editing ? 'Salvar peça' : 'Adicionar peça'}</BusyLabel></button>{editing && <button data-support-target="entries-cancel-part" type="button" className="btn" onClick={reset}>Cancelar</button>}</div>
    </form>
  </section>;
}

function PartPhotos({ partId, partName, writable, busy, mutate, reportIssue }) {
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState('');
  // H22: the counter is server-confirmed only. While a change is in flight the last confirmed
  // list stays on screen and this flag tells the operator that a new count is on its way.
  const [pending, setPending] = useState(null);
  // H19: deleting a photo is destructive and used to happen on a single click. It now asks the
  // same way deleting a whole part already did, naming the part and the side so the operator can
  // tell which photo is about to disappear.
  const dialog = useDialog();
  const reload = async () => setPhotos(await api.partPhotos(partId));
  useEffect(() => { let active = true; api.partPhotos(partId).then(data => { if (active) setPhotos(data); }).catch(problem => { if (active) { reportIssue?.('photo',issueCode('photo',problem)); setError(parameterError(problem)); } }); return () => { active = false; }; }, [partId]);
  async function change(kind, actionName, action) {
    setPending({ kind, action: actionName });
    // A rejected change reports its own reason; failing here must leave the panel usable.
    try { await mutate(action); }
    finally { setPending(null); }
  }
  async function upload(kind, event) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    reportIssue?.('photo',null);
    if (!['image/jpeg', 'image/png'].includes(file.type)) { reportIssue?.('photo','format'); setError('Escolha uma foto JPEG ou PNG.'); return; }
    if (file.size > 10 * 1024 * 1024) { reportIssue?.('photo','size'); setError('A foto excede 10 MB. Escolha um arquivo menor.'); return; }
    setError('');
    await change(kind, 'upload', async () => {
      try { await api.uploadPartPhoto(partId, kind, file); await reload(); }
      catch (problem) { reportIssue?.('photo',issueCode('photo',problem)); throw problem; }
    });
  }
  async function remove(kind, photo) {
    const label = kind === 'BEFORE' ? 'antes' : 'depois';
    if (!await dialog.confirm(`Excluir a foto ${label} de ${partName}? A foto será removida da evidência e não pode ser recuperada.`, 'Excluir foto')) return;
    setError('');
    await change(kind, 'delete', async () => { await api.deletePartPhoto(partId, photo.id); await reload(); });
  }
  return <div className="part-photos">
    {error && <p role="alert" className="inline-message inline-message--danger">{error}</p>}
    {!photos && !error && <p className="text-xs">Carregando fotos…</p>}
    <div className="photo-columns">
      {['BEFORE', 'AFTER'].map(kind => {
        const list = photos?.filter(photo => photo.kind === kind) ?? [];
        const label = kind === 'BEFORE' ? 'Antes' : 'Depois';
        const full = list.length >= 5;
        const columnPending = pending?.kind === kind ? pending.action : null;
        return <section key={kind} className="photo-column" aria-busy={Boolean(columnPending)}>
          <header className="photo-column-head"><h5>{label} · {list.length}/5</h5><span>{full ? 'Limite atingido' : `${5 - list.length} disponível(is)`}</span></header>
          {columnPending && <p role="status" className="inline-message inline-message--info">{columnPending === 'upload' ? 'Enviando foto' : 'Excluindo foto'} {label.toLowerCase()}…</p>}
          {list.length > 0 && <ul className="photo-grid">
            {list.map(photo => <li key={photo.id} className="photo-item">
              <PhotoThumbnail partId={partId} photo={photo} reportIssue={reportIssue} />
              <button data-support-explain="entries-remove-photo" type="button" className="btn btn-danger text-xs" disabled={!writable || busy || Boolean(pending)} onClick={() => remove(kind, photo)}>Excluir {label.toLowerCase()}</button>
            </li>)}
          </ul>}
          <label className={`photo-upload${!writable || busy || pending || !photos || full ? ' is-disabled' : ''}`}>
            <span>{full ? `Limite de 5 fotos ${label.toLowerCase()} atingido` : `Adicionar foto ${label}`}</span>
            <input type="file" accept="image/jpeg,image/png" disabled={!writable || busy || Boolean(pending) || !photos || full} onChange={event => upload(kind, event)} />
          </label>
        </section>;
      })}
    </div>
  </div>;
}

/** A grid thumbnail for one stored photo. A large capture is decoded once into a small bitmap for the
 * grid while the viewer keeps the full object URL, and every failure is stated with a retry instead
 * of leaving the placeholder loading forever (R3-H04). */
export function PhotoThumbnail({ partId, photo, previewTimeoutMs, reportIssue }) {
  const [url, setUrl] = useState('');
  const [thumb, setThumb] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true, objectUrl;
    setError(false); setUrl(''); setThumb('');
    api.partPhoto(partId, photo.id).then(response => response.blob()).then(async blob => {
      if (!active) return;
      // A declared non-image payload is a real failure (an error page saved as a photo); a blob
      // without a declared type is still rendered, as stored legacy photos may carry none.
      const declared = String(blob.type || '');
      if (declared && !declared.startsWith('image/')) throw new Error('not_an_image');
      const preview = await buildPhotoPreview(blob, { timeoutMs: previewTimeoutMs });
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setThumb(preview);
      setUrl(objectUrl);
    }).catch(problem => { if (active) { reportIssue?.('photo',issueCode('photo',problem)); setError(true); } });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [partId, photo.id, attempt, previewTimeoutMs]);
  if (error) return <span className="photo-thumb-placeholder" role="status">Não foi possível carregar a foto. <button data-support-target="entries-retry-photo" type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></span>;
  const label = `Foto ${photo.kind === 'BEFORE' ? 'antes' : 'depois'}`;
  return <PhotoViewer label={label} url={url} thumbnailUrl={thumb} thumbnailClassName="photo-thumb" triggerClassName="photo-trigger" placeholderClassName="photo-thumb-placeholder" />;
}

/** The one enlarged-photo viewer. The parts panel and the equipment history open the same dialog,
 * so the evidence is read the same way wherever it is found. */
export function PhotoViewer({ label, url, thumbnailUrl, thumbnailClassName, triggerClassName, placeholderClassName, note, downloadName }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null), closeButton = useRef(null);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    // Escape is claimed in the capture phase so a surrounding dialog or the parts panel cannot close
    // first and leave the viewer behind: the viewer is the innermost surface and always closes (R3-H03).
    const onKey = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); trigger.current?.focus(); };
  }, [open]);
  if (!url) return <span className={placeholderClassName}>Carregando foto…</span>;
  return <>
    <button data-support-target="entries-photo" ref={trigger} type="button" className={triggerClassName} onClick={() => setOpen(true)} aria-label={`Ampliar ${label}`} title={`Ampliar ${label}`}>
      <img src={thumbnailUrl || url} alt={label} className={thumbnailClassName} />
      {note && <span className="photo-trigger-label">{note}</span>}
    </button>
    {open && <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label={label} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="photo-lightbox-actions">
        <a data-support-explain="entries-photo-download" className="btn photo-lightbox-download" href={url} download={downloadName || `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jpg`}>Baixar foto</a>
        <button data-support-explain="entries-photo-close" ref={closeButton} type="button" className="btn photo-lightbox-close" onClick={() => setOpen(false)}>Fechar</button>
      </div>
      <img src={url} alt={label} />
      {note && <p className="photo-lightbox-label">{note}</p>}
    </div>}
  </>;
}
