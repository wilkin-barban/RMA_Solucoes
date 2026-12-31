import { useEffect, useMemo, useRef, useState } from 'react';
import { api, parameterError } from '../../api.js';
import { brl, dateReading, equalWindowRefusal, futureVisitConfirmation, hours, isAcceptedDate, longVisitConfirmation, neutralDateForMonth, settleDateInput } from '../../format.js';
import WizardDialog from '../../components/WizardDialog.jsx';
import { contractLabel } from '../parameters/contractLabel.js';
import { seedEntryAmount } from '../Entries.jsx';
import BrDateField, { BrTimeField } from '../../components/BrDateField.jsx';
import { useDialog } from '../../components/DialogProvider.jsx';

// One neutral visit for the selected month; changing client or contract starts from it again,
// date, times, type, pauses, note and machines included (auditoria 17/12, H4).
const blankVisit = month => ({ date: neutralDateForMonth(month), attendance: 'BILLED', start: '08:00', end: '17:00', lunch: false, dinner: false, holiday: false, note: '', equipmentIds: [] });

export default function EntryWizard({ shared, onClose, onSuccess, onClientWizard }) {
  const [step, setStep] = useState(1), [clientId, setClientId] = useState(shared.clientId), [contractId, setContractId] = useState(shared.contractId);
  const [form, setForm] = useState(() => blankVisit(shared.month));
  const dialog = useDialog();
  const [equipment, setEquipment] = useState(null), [equipmentError, setEquipmentError] = useState('');
  const [preview, setPreview] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const uuid = useRef(crypto.randomUUID());
  // Until the operator picks machines by hand, a client with exactly one
  // machine has it preselected, as in Lançamentos and in Peças (N4).
  const equipmentTouched = useRef(false);
  // Same guard as the inline entry form: a damaged year segment returns to the last accepted date.
  const lastAcceptedDate = useRef(form.date);
  useEffect(() => { if (isAcceptedDate(form.date)) lastAcceptedDate.current = form.date; }, [form.date]);
  const generation = useRef(0);
  const available = shared.contracts.filter(item => item.clientId === clientId);
  const validScope = available.some(item => item.id === contractId);
  const fixed = available.find(item => item.id === contractId)?.contractType === 'FIXED_MONTHLY';
  const payload = useMemo(() => ({ clientUuid: uuid.current, contractId, ...form, ...(fixed && form.chargeTreatment ? { chargeTreatment: form.chargeTreatment } : { chargeTreatment: undefined }), start: form.attendance === 'ABSENCE' ? undefined : form.start, end: form.attendance === 'ABSENCE' ? undefined : form.end, note: form.note || undefined, materials: [] }), [contractId, form, fixed]);
  const signature = JSON.stringify(payload);
  const update = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const resetVisit = () => { const fresh = blankVisit(shared.month); lastAcceptedDate.current = fresh.date; equipmentTouched.current = false; setForm(fresh); setPreview(null); setError(''); };
  const updateDate = value => { setError(''); update('date', value); };
  const settleDate = () => {
    const settled = settleDateInput(form.date, lastAcceptedDate.current);
    if (!settled.notice) return;
    update('date', settled.value);
    setError(settled.notice);
  };
  useEffect(() => {
    let alive = true;
    setEquipment(null); setEquipmentError('');
    if (clientId) api.equipments(clientId).then(data => { if (alive) setEquipment(data); }).catch(problem => { if (alive) setEquipmentError(parameterError(problem)); });
    return () => { alive = false; };
  }, [clientId]);
  useEffect(() => {
    if (!equipment || equipmentTouched.current || equipment.length !== 1) return;
    setForm(previous => previous.equipmentIds.length ? previous : { ...previous, equipmentIds: [equipment[0].id] });
  }, [equipment]);
  useEffect(() => {
    const current = ++generation.current;
    setPreview(null);
    if (step !== 3 || !validScope || !equipment) return;
    setError('');
    const timer = setTimeout(() => api.createPreview(payload).then(data => { if (generation.current === current) setPreview({ signature, data }); }).catch(problem => { if (generation.current === current) setError(parameterError(problem)); }), 250);
    return () => { clearTimeout(timer); generation.current += 1; };
  }, [signature, step, validScope, equipment]);
  async function next() {
    setError('');
    if (step === 1 && !validScope) return setError('Selecione um cliente e um contrato válido.');
    if (step === 2) {
      const settled = settleDateInput(form.date, lastAcceptedDate.current);
      if (settled.notice) { update('date', settled.value); return setError(settled.notice); }
    }
    if (step === 2 && (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || (form.attendance !== 'ABSENCE' && (!form.start || !form.end)))) return setError('Informe a data e os horários do atendimento.');
    if (step === 2 && fixed && !form.chargeTreatment) return setError('Selecione se o atendimento está incluído na mensalidade ou é extra.');
    if (step === 2 && equalWindowRefusal(form)) return setError(equalWindowRefusal(form));
    if (step < 3) { setStep(step + 1); return; }
    if (!validScope || !equipment || preview?.signature !== signature) return setError('Aguarde uma prévia atualizada antes de salvar.');
    setBusy(true);
    // Same UI-only proposed guard as the module form: over twelve gross hours is confirmed by
    // name, and cancelling sends nothing. Busy keeps the wizard itself from closing meanwhile.
    const longVisit = longVisitConfirmation(form);
    if (longVisit && !await dialog.confirm(longVisit, 'Atendimento longo')) { setBusy(false); return; }
    // B5 (auditoria 2026-12): the same future-date confirmation as the module form.
    const futureVisit = futureVisitConfirmation(form);
    if (futureVisit && !await dialog.confirm(futureVisit, 'Data no futuro')) { setBusy(false); return; }
    try { const saved = await api.createEntry(payload); seedEntryAmount(saved?.id, saved?.amountCents); shared.selectScope(clientId, contractId); shared.setMonth(form.date.slice(0, 7)); shared.refreshData(); onSuccess('Lançamento cadastrado com sucesso.'); }
    catch (problem) { setError(parameterError(problem)); }
    finally { setBusy(false); }
  }
  return <WizardDialog title="Novo lançamento" subtitle="Registre o atendimento e confira a prévia antes de salvar." step={step} busy={busy} error={error || equipmentError} onClose={onClose} onBack={() => { setError(''); setStep(step - 1); }} onNext={next} nextLabel={step === 3 ? 'Salvar lançamento' : undefined} nextDisabled={step === 3 && (!equipment || preview?.signature !== signature)}>
    {step === 1 && <div className="wizard-grid">
      <label className="wizard-label">Cliente<select className="field mt-1" value={clientId} onChange={event => { const id = event.target.value; setClientId(id); setContractId(shared.contracts.find(item => item.clientId === id)?.id ?? ''); resetVisit(); }}><option value="" disabled hidden>Selecione</option>{shared.clients.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="wizard-label">Contrato<select className="field mt-1" value={contractId} onChange={event => { setContractId(event.target.value); resetVisit(); }}><option value="" disabled hidden>Selecione</option>{available.map(item => <option key={item.id} value={item.id}>{contractLabel(item)}</option>)}</select></label>
      {!available.length && <div><p>Nenhum contrato para este cliente. Cadastre um cliente e contrato para começar.</p><button data-support-explain="overview-client-wizard" className="btn mt-3" type="button" onClick={onClientWizard}>Novo cliente e contrato</button></div>}
    </div>}
    {step === 2 && <div className="wizard-grid">
      <div className="wizard-label"><BrDateField id="wizard-entry-date" label="Data" value={form.date} onChange={updateDate} onBlur={settleDate} /></div>
      <label className="wizard-label">Tipo<select className="field mt-1" value={form.attendance} onChange={event => update('attendance', event.target.value)}><option value="BILLED">Cobrado</option><option value="UNBILLED_SERVICE">Sem cobrança</option><option value="ABSENCE">Ausência</option></select></label>
      {fixed && <label className="wizard-label">Tratamento da cobrança<select className="field mt-1" value={form.chargeTreatment ?? ''} onChange={event => update('chargeTreatment', event.target.value)}><option value="" disabled hidden>Selecione</option><option value="INCLUDED">Incluído na mensalidade</option><option value="EXTRA">Extra</option></select></label>}
      {form.attendance !== 'ABSENCE' && <><BrTimeField label="Início" labelClassName="wizard-label" value={form.start} onChange={next => update('start', next)} /><BrTimeField label="Fim" labelClassName="wizard-label" value={form.end} onChange={next => update('end', next)} /></>}
      <fieldset className="wizard-wide"><legend>Pausas e feriado</legend><div className="wizard-checks">{[['lunch', 'Almoço'], ['dinner', 'Janta'], ['holiday', 'Feriado']].map(([key, label]) => <label key={key}><input type="checkbox" checked={form[key]} onChange={event => update(key, event.target.checked)} /> {label}</label>)}</div></fieldset>
    </div>}
    {step === 3 && <><fieldset disabled={busy}><legend>Equipamentos</legend><div className="wizard-checks">{equipment?.map(item => <label key={item.id}><input type="checkbox" checked={form.equipmentIds.includes(item.id)} onChange={event => { equipmentTouched.current = true; update('equipmentIds', event.target.checked ? [...form.equipmentIds, item.id] : form.equipmentIds.filter(id => id !== item.id)); }} /> {item.name}</label>)}{equipment && !equipment.length && <span>Nenhum equipamento cadastrado.</span>}{!equipment && !equipmentError && <span>Carregando equipamentos…</span>}</div></fieldset>
      <label className="wizard-label">Observação<textarea className="field mt-1" rows={2} maxLength={2000} value={form.note} disabled={busy} onChange={event => update('note', event.target.value)} /></label>
      <div className="wizard-preview" aria-live="polite">{preview?.signature === signature ? <><strong>Prévia: {brl(preview.data.amountCents)}</strong><p>Normal {hours(preview.data.normalMinutes)} · Extra {hours(preview.data.extraMinutes)} · Especial {hours(preview.data.specialMinutes)}</p></> : <p>{error || equipmentError ? 'Prévia indisponível.' : 'Calculando prévia…'}</p>}</div></>}
  </WizardDialog>;
}
