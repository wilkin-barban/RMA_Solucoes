import { useEffect, useRef, useState } from 'react';
import { api, localIsoDate, parameterError } from '../api.js';
import { brl, brlInput, dateBR, dateReading, mergedCostInput, parseBrlCents, roundCostInput, settleCostInput } from '../format.js';
import BrDateField from './BrDateField.jsx';
import { BusyLabel } from './SaveFeedback.jsx';

// One readable panel for the one fact: how the external invoice compares with the frozen
// total. The closing module shows it inside the invoice form (and points the disabled
// advance button at it); the assisted wizard has no invoice form while the closing is SENT,
// so it renders this same panel instead of wording the difference a second way. Only a
// smaller invoice blocks anything, exactly like the backend: billing or paying it would
// write off money still owed. A larger invoice is the official document and the amount to
// collect, so it warns and lets the closing advance.
export function InvoiceDifferenceMessage({ closing, id, className = 'mt-1', correctInModule = false }) {
  if (!closing || closing.state === 'DRAFT') return null;
  // Billing requires the registered external invoice (server rule, mirrored from Android):
  // in SENT without one, this panel is the visible reason the advance stays disabled.
  if (closing.state === 'SENT' && (!closing.invoiceNumber || closing.invoiceTotalCents == null)) {
    return <p id={id} className={`${className} inline-message inline-message--danger`} role="alert">Registre a fatura externa antes de marcar o fechamento como faturado.</p>;
  }
  if (closing.differenceCents == null) return null;
  // The API returns the difference against the frozen snapshot total, so the snapshot
  // total is recovered from the invoice instead of recalculating the month here.
  const frozenCents = closing.invoiceTotalCents != null ? closing.invoiceTotalCents - closing.differenceCents : null;
  if (closing.differenceCents === 0) {
    return <p id={id} className={`${className} inline-message inline-message--success`} role="status">Total da fatura confere com o total apurado do mês.</p>;
  }
  if (closing.differenceCents < 0) {
    return (
      <p id={id} className={`${className} inline-message inline-message--danger`} role="alert">
        Faltam {brl(Math.abs(closing.differenceCents))}: fatura externa {brl(closing.invoiceTotalCents)}
        {frozenCents != null ? ` · total apurado ${brl(frozenCents)}` : ''}.
        {closing.state === 'PAID' ? '' : correctInModule
          ? ' Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, no módulo Fechamento: enquanto faltar valor, «Marcar como faturado» fica bloqueado.'
          : ' Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo: enquanto faltar valor, o fechamento não pode ser marcado como faturado nem pago.'}
      </p>
    );
  }
  return (
    <p id={id} className={`${className} inline-message inline-message--warn`} role="status">
      Diferença de {brl(Math.abs(closing.differenceCents))} a maior: fatura externa {brl(closing.invoiceTotalCents)}
      {frozenCents != null ? ` · total apurado ${brl(frozenCents)}` : ''}. A fatura externa é o documento oficial deste fechamento e o valor a cobrar.
      {closing.state === 'SENT'
        ? ' Confira os valores; se estiverem certos, você pode marcar como faturado.'
        : closing.state === 'BILLED' ? ' Confira os valores antes de registrar o pagamento.' : ''}
    </p>
  );
}

export default function InvoiceForm({ closing, onSaved, differenceMessageId }) {
  const hasInvoice = Boolean(closing?.invoiceNumber) && closing?.invoiceTotalCents != null;
  // A paid closing is closed evidence, not a checklist: it is never told to register an invoice,
  // even when it never had one (legacy PAID rows imported by the migration carry no invoice).
  // The immutable notice below stays as the readonly explanation in both cases.
  const paid = closing?.state === 'PAID';
  const [number, setNumber] = useState(closing?.invoiceNumber ?? '');
  // H32: the total is a pt-BR amount, not a number control. A registered total may carry a fraction
  // of a cent from the month arithmetic, so it is shown rounded; typing keeps the comma and groups
  // the thousands the same way the part cost does.
  const [total, setTotal] = useState(hasInvoice ? brlInput(Math.round(closing.invoiceTotalCents)) : '');
  const [issuedAt, setIssuedAt] = useState(closing?.invoiceIssuedAt ?? localIsoDate());
  // OBS-05: a negotiated due date is recorded as given; empty keeps the contract term deciding.
  const [dueDate, setDueDate] = useState(closing?.dueDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // What the fields are compared against: the invoice registered on the closing, replaced by
  // the exact server answer after a successful save in this instance. The parents key this
  // form by closing, number and total only, so a dates-only correction keeps the instance
  // mounted; this snapshot, not the remount, is what disables the button again after saving.
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const registered = savedSnapshot ?? (hasInvoice ? {
    number: closing.invoiceNumber,
    totalCents: Math.round(closing.invoiceTotalCents),
    issuedAt: closing.invoiceIssuedAt ?? '',
    dueDate: closing.dueDate ?? '',
  } : null);
  // An unparseable total counts as a change, so the button stays available and the submit
  // keeps reporting the format error exactly as before. Without a registered invoice the
  // form is always submittable, as it was.
  const typedTotalCents = parseBrlCents(settleCostInput(total));
  const dirty = !registered
    || number.trim() !== registered.number
    || typedTotalCents !== registered.totalCents
    || issuedAt !== registered.issuedAt
    || dueDate !== registered.dueDate;
  const inFlight = useRef(false);
  // A response is only useful for the instance that started it: once this form unmounts
  // (scope change, reopen, reload) its result must never reach the parent closing.
  const mounted = useRef(true);
  const generation = useRef(0);
  // The setup repeats under StrictMode; without resetting `mounted` the simulated remount
  // would discard every legitimate response in development.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, []);

  async function save(event) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!number.trim()) { setError('Informe o número da fatura externa.'); return; }
    const settledTotal = settleCostInput(total);
    if (settledTotal !== total) setTotal(settledTotal);
    const totalCents = parseBrlCents(settledTotal);
    if (totalCents === null || !Number.isInteger(totalCents)) {
      setError('Informe o total da fatura em reais, com até duas casas decimais.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedAt)) { setError('Informe a data de emissão da fatura.'); return; }
    const closingId = closing.id;
    const token = generation.current + 1;
    generation.current = token;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await api.registerInvoice(closingId, { number: number.trim(), totalCents, issuedAt, ...(dueDate ? { dueDate } : {}) });
      if (!mounted.current || token !== generation.current) return;
      // The saved values are the new comparison baseline: the button disables again at once,
      // and the due date field shows the effective date the server stored (it derives one
      // from the contract term when the field is left empty).
      setSavedSnapshot({ number: saved.invoiceNumber, totalCents: saved.invoiceTotalCents, issuedAt: saved.invoiceIssuedAt, dueDate: saved.dueDate ?? '' });
      setDueDate(saved.dueDate ?? '');
      // Report the exact closing this request was opened for; the parent rejects it if the
      // closing was replaced by a scope change, reopen or reload in the meantime.
      onSaved?.(closing, saved);
    } catch (problem) {
      if (!mounted.current || token !== generation.current) return;
      setError(parameterError(problem));
    } finally {
      if (mounted.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section aria-labelledby="invoice-section-title">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-line-soft pb-2">
        <h2 id="invoice-section-title" className="text-sm font-semibold text-text">Fatura externa da Receita Federal</h2>
        <span className="text-xs text-muted">Emitida fora do sistema</span>
      </div>
      {hasInvoice
        ? <p className="mt-1 text-sm leading-relaxed text-soft">
            Fatura {closing.invoiceNumber} · {brl(closing.invoiceTotalCents)}
            {closing.invoiceIssuedAt ? ` · emitida em ${dateBR(closing.invoiceIssuedAt)}` : ''}
            {closing.dueDate ? ` · vencimento ${dateBR(closing.dueDate)}` : ''}
          </p>
        : paid
          // H43: the missing evidence is stated, never turned into an instruction the paid
          // closing would refuse.
          ? <p className="mt-1 text-sm leading-relaxed text-soft">Este fechamento está pago e não tem fatura externa registrada.</p>
          : <p className="mt-1 text-sm leading-relaxed text-soft">Registre o número, o total e a emissão da fatura externa para liberar o pagamento.</p>}
      <InvoiceDifferenceMessage closing={closing} id={differenceMessageId} />
      {paid
        ? <p className="mt-2 text-sm leading-relaxed text-soft">A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura.</p>
        : closing?.state === 'DRAFT'
          ? <p className="mt-2 text-sm leading-relaxed text-soft">O fechamento está em rascunho. Envie para conferência para registrar a fatura externa.</p>
          : <form onSubmit={save} className="mt-2 grid items-end gap-2 sm:grid-cols-2">
              <label className="min-w-0 text-xs text-muted">Número da fatura externa
                <input id="invoice-number" className="field mt-1" required maxLength={200} value={number} onChange={event => setNumber(event.target.value)} />
              </label>
              <label className="min-w-0 text-xs text-muted">Total da fatura (R$)
                <input id="invoice-total" className="field mt-1 tabular" type="text" inputMode="decimal" autoComplete="off" required value={total} onChange={event => setTotal(mergedCostInput(event.target.value, { inputType: event.nativeEvent?.inputType, previous: total }))} onBlur={() => setTotal(roundCostInput(total))} />
              </label>
              <label className="min-w-0 text-xs text-muted">Emissão da fatura
                <input id="invoice-issued-at" className="field mt-1" type="date" required value={issuedAt} onChange={event => setIssuedAt(event.target.value)} />
              </label>
              <BrDateField id="invoice-due-date" label="Vencimento (opcional)" value={dueDate} required={false} onChange={setDueDate} />
              <button data-support-target="closing-save-invoice" className="btn btn-primary text-xs sm:col-span-2 sm:justify-self-start" type="submit" disabled={busy || !dirty}><BusyLabel busy={busy} busyText="Salvando…">Salvar fatura</BusyLabel></button>
              {error && <p className="sm:col-span-2 inline-message inline-message--danger" role="alert">{error}</p>}
            </form>}
    </section>
  );
}
