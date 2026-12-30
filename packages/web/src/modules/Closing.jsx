import { issueCode } from './support-assistance.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import { ownsClosing as ownsClosingIdentity } from './closingIdentity.js';
import { BillingBreakdown, StatusHelp } from './Overview.jsx';
import { brl, hours, whatsappSummary } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import InvoiceForm from '../components/InvoiceForm.jsx';
import PaymentForm from '../components/PaymentForm.jsx';
import PdfBlockedMessage from '../components/PdfBlockedMessage.jsx';
import { downloadPdf, openPdfInNewTab } from '../pdfWindow.js';
import { BusyLabel, SaveFeedback, useSaveAction } from '../components/SaveFeedback.jsx';

// PAID is intentionally absent: the paid state is only reachable through the validated payment
// endpoint, never by a plain status transition.
const next = { DRAFT: 'SENT', SENT: 'BILLED' };
const stateLabels = { DRAFT: 'Rascunho', SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' };
const advanceLabels = { DRAFT: 'Enviar para conferência', SENT: 'Marcar como faturado' };
// Fields the closing detail owns; a fresh read is the authority for them.
const detailFields = ['state', 'lockedAt', 'reopenedReason', 'invoiceNumber', 'invoiceTotalCents', 'invoiceIssuedAt', 'dueDate',
  'differenceCents', 'matchesTotal', 'paidAt', 'payerCnpj', 'pixReference', 'paidAmountCents'];
const closingFields = fresh => Object.fromEntries(detailFields.map(field => [field, fresh[field] ?? null]));

export default function Closing({ shared }) {
  const { contractId, month, clients, contracts } = shared;
  const [closing, setClosing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();
  const [detailError, setDetailError] = useState('');
  const save = useSaveAction();
  const busy = save.busy;
  // What a busy closing is doing, in the operator's words (auditoria 17/12, H9): creating the
  // draft and refreshing after it used to be a silent wait with Enviar disabled for no stated reason.
  const [progress, setProgress] = useState('');
  const pdfSave = useSaveAction();
  const pdfBusy = pdfSave.busy;
  const [pdfFallback, setPdfFallback] = useState(null);
  const [reason, setReason] = useState('');
  const [paymentLocked, setPaymentLocked] = useState(false);
  const loadToken = useRef(0);
  const detailToken = useRef(0);
  // Every registered invoice increments the generation: a detail read that started before the
  // save still describes the previous invoice and must never be applied (R3-001).
  const saveGeneration = useRef(0);
  const closingRef = useRef(null);
  const scopeRef = useRef({ contractId, month });

  scopeRef.current = { contractId, month };
  useEffect(() => { closingRef.current = closing; }, [closing]);
  useEffect(() => { if (!closing) setPaymentLocked(false); }, [closing]);

  const load = async () => {
    const token = ++loadToken.current;
    detailToken.current += 1;
    closingRef.current = null;
    setError(''); setClosing(null); setDetail(null); setDetailError(''); setSummary(null); setPdfFallback(null); pdfSave.setFeedback(null);
    try {
      const list = await api.closings(contractId);
      if (token !== loadToken.current) return;
      const current = list.find(item => item.month === month) ?? null;
      closingRef.current = current;
      setClosing(current);
      const nextSummary = await api.summary(contractId, month);
      if (token !== loadToken.current) return;
      setSummary(nextSummary);
      if (current) {
        // The payment form needs the durable history of this closing before it may authorize anything.
        // A detail read failure only blocks the payment/history panel, never the monthly summary.
        try {
          const saved = saveGeneration.current;
          const fresh = await api.closing(current.id);
          // A read started before a newer invoice save carries the superseded invoice fields: only
          // the read nobody superseded may correct the row (R3-001).
          if (token === loadToken.current && saved === saveGeneration.current && fresh?.id === current.id) {
            setDetail(fresh);
            // The closing row came from the list before this detail read: keep its invoice and state
            // fields consistent with the durable detail so the form never authorizes from a stale state.
            setClosing(row => (row && row.id === fresh.id ? { ...row, ...closingFields(fresh) } : row));
          }
        } catch (problem) {
          if (token === loadToken.current) setDetailError(parameterError(problem));
        }
      }
    } catch (problem) { if (token === loadToken.current) setError(parameterError(problem)); }
  };
  useEffect(() => {
    // A result belongs to the scope that produced it: changing client or month
    // never leaves the previous closing's success or error on screen.
    save.setFeedback(null); pdfSave.setFeedback(null);
    if (!contractId || !month) { loadToken.current += 1; detailToken.current += 1; closingRef.current = null; setClosing(null); setDetail(null); setSummary(null); setError(''); return; }
    load();
    return () => { loadToken.current += 1; detailToken.current += 1; };
  }, [contractId, month]);

  // A refresh is a genuinely new read: the payment form may only end an uncertain outcome with a
  // detail it did not have before. The host keeps the returned object and mirrors its fields.
  const refreshDetail = useCallback(async (historyOnly = false) => {
    const active = closingRef.current;
    const id = active?.id;
    if (!id) return null;
    const generation = loadToken.current;
    const saved = saveGeneration.current;
    const scope = { ...scopeRef.current };
    const token = ++detailToken.current;
    try {
      const fresh = await api.closing(id);
      if (generation !== loadToken.current || token !== detailToken.current) return null;
      // A save that happened after this read started supersedes it: returning null keeps the form
      // from using a stale detail to end an uncertain outcome.
      if (saved !== saveGeneration.current) return null;
      if (scopeRef.current.contractId !== scope.contractId || scopeRef.current.month !== scope.month) return null;
      if (closingRef.current?.id !== id || fresh?.id !== id) return null;
      setDetailError('');
      setDetail(fresh);
      setClosing(current => {
        if (!current || current.id !== fresh.id || saved !== saveGeneration.current) return current;
        // A same-state history read may be older than the invoice write echo, but a changed
        // state must update the controls and payment fields from the authoritative detail.
        if (historyOnly === true && current.state === fresh.state) return current;
        return { ...current, ...closingFields(fresh) };
      });
      return fresh;
    } catch (problem) {
      if (generation === loadToken.current && token === detailToken.current) setDetailError(parameterError(problem));
      return null;
    }
  }, []);

  // The form owns navigation while a write is pending or its outcome is unresolved, including the
  // shell navigation: the app must never unmount this closing through the sidebar, the account
  // module or a user logout before the payment is resolved.
  const handleLockChange = useCallback(locked => setPaymentLocked(Boolean(locked)), []);
  const reportPaymentLock = shared.onPaymentLock;
  useEffect(() => { reportPaymentLock?.(paymentLocked); }, [paymentLocked, reportPaymentLock]);
  useEffect(() => () => { reportPaymentLock?.(false); }, [reportPaymentLock]);
  const handlePaid = useCallback(result => {
    setClosing(current => {
      if (!current || result?.id !== current.id) return current;
      const payment = result.payment ?? {};
      return {
        ...current,
        state: result.state ?? 'PAID',
        paidAt: payment.paidAt ?? current.paidAt,
        payerCnpj: payment.payerCnpj ?? current.payerCnpj,
        pixReference: payment.pixReference ?? current.pixReference,
        paidAmountCents: payment.amountCents ?? current.paidAmountCents
      };
    });
    // The durable history is refreshed: the recorded payment must be visible, not only assumed.
    shared.refreshData?.();
    return refreshDetail();
  }, [refreshDetail]);

  const activeContract = contracts.find(contract => contract.id === (closing?.contractId ?? contractId)) ?? null;
  const activeClient = clients.find(client => client.id === activeContract?.clientId) ?? null;
  function addCnpj() {
    if (activeClient) shared.selectScope?.(activeClient.id, activeContract?.id ?? contractId);
    shared.openModule?.('parameters');
  }

  // One synchronous lock for every closing write (auditoria final 17/12):
  // create and advance had no busy guard at all, so a second click before the
  // render could repeat them, and neither said it had worked.
  async function create() {
    if (paymentLocked || !month || save.inFlight.current) return;
    setProgress('Criando rascunho…');
    try {
      await save.run(async () => {
        const created = await api.createClosing({ contractId, month });
        setClosing(created); setProgress('Atualizando fechamento…'); await load();
        // The mascot reads the closing state through the shared revision:
        // without this bump its reminders kept the previous state until the
        // next minute tick (reauditoria 17/12, N1).
        shared.refreshData?.();
        return 'Rascunho do fechamento criado.';
      }, problem => parameterError(problem));
    } finally { setProgress(''); }
  }
  async function advance() {
    if (paymentLocked || !closing || !next[closing.state] || save.inFlight.current) return;
    const target = next[closing.state];
    setProgress(target === 'SENT' ? 'Enviando para conferência…' : 'Marcando como faturado…');
    try {
      await save.run(async () => {
        await api.transition(closing.id, target); await load();
        shared.refreshData?.();
        return target === 'SENT' ? 'Fechamento enviado para conferência.' : 'Fechamento marcado como faturado.';
      }, problem => parameterError(problem));
    } finally { setProgress(''); }
  }
  async function reopen(event) {
    event.preventDefault();
    if (paymentLocked || save.inFlight.current) return;
    setProgress('Reabrindo fechamento…');
    try {
      await save.run(async () => { await api.reopen(closing.id, reason); setReason(''); await load(); shared.refreshData?.(); return 'Fechamento reaberto.'; },
        problem => parameterError(problem));
    } finally { setProgress(''); }
  }
  async function openPdf() {
    if (pdfSave.inFlight.current || !closing) return;
    shared.recordSupportIssue?.('pdf',null);
    setPdfFallback(null);
    await pdfSave.run(async () => {
      // The tab is reserved inside this click and a blocked tab comes back as
      // one message with the download and a retry, never as silence (H2).
      const result = await openPdfInNewTab({ request: () => api.closingPdf(closing.id), filename: `fechamento-${month}.pdf` });
      if (result.status === 'blocked') { setPdfFallback(result); return ''; }
      return 'PDF do fechamento aberto em uma nova guia.';
    }, problem => { shared.recordSupportIssue?.('pdf',issueCode('pdf',problem)); return problem?.payload?.detail ?? parameterError(problem); });
  }
  // A real download beside the viewer (auditoria final 17/12): a popup can be
  // swallowed by the browser, a downloaded file can be checked. Same
  // validation, same single feedback panel.
  async function downloadClosingPdf() {
    if (pdfSave.inFlight.current || !closing) return;
    shared.recordSupportIssue?.('pdf',null);
    setPdfFallback(null);
    await pdfSave.run(async () => {
      await downloadPdf({ request: () => api.closingPdf(closing.id), filename: `fechamento-${month}.pdf` });
      return `PDF baixado: fechamento-${month}.pdf.`;
    }, problem => { shared.recordSupportIssue?.('pdf',issueCode('pdf',problem)); return problem?.payload?.detail ?? parameterError(problem); });
  }

  const clientName = activeClient?.name ?? '';
  // The identity of a closing is its row id under the scope it belongs to, never the object
  // instance: a detail read that completes while a save is in flight replaces the row without
  // changing which closing it is, so the successful response must still be applied (R3-001). A
  // scope change is another closing (or none), and a reopen, transition or payment between the save
  // and its response is a real state change: both drop the late response entirely.
  const ownsClosing = row => ownsClosingIdentity(closingRef.current, row, scopeRef.current);
  const invoiceSaved = (registeredClosing, saved) => {
    if (!ownsClosing(registeredClosing)) return;
    // The save supersedes every detail read already in flight; their invoice fields are older
    // than the invoice just registered, so they are never applied to this row.
    saveGeneration.current += 1;
    const target = closingRef.current;
    setClosing(current => (current && target && current.id === target.id ? { ...current, ...saved } : current));
    void refreshDetail(true);
    // A registered invoice changes what the mascot may say next (registered is
    // not the same as sufficient); refresh its facts at once (N1).
    shared.refreshData?.();
    save.setFeedback({ kind: 'success', message: 'Fatura externa registrada.' });
  };
  // A DRAFT summary is live; a summary obtained before a concurrent reopen can instead
  // be a frozen snapshot. Require both response scope and state before comparing.
  const liveCents = summary?.totals?.amountCents;
  // The summary repeats the state the panel already shows; a PAID closing read from the list keeps
  // its durable invoice fields, and the parts total comes from the same month summary the panel
  // prints. Nothing here is derived from the payment form or from the invoice form's typed values.
  // The closing row is the only state there is: a preview without one is not a draft, whatever
  // compatibility state the summary still carries (auditoria 17/12, H9).
  const shownState = closing?.state ?? null;
  const stateText = closing ? stateLabels[closing.state] ?? closing.state : 'Sem fechamento · Prévia';
  const message = summary ? whatsappSummary({
    clientName,
    month,
    totals: summary.totals,
    stateLabel: stateText,
    invoiceNumber: closing?.invoiceNumber,
    partsTotalCents: summary.partsTotalCents,
    parts: summary.parts,
    entries: summary.entries
  }) : '';
  const invoiceCents = closing?.invoiceTotalCents;
  // Only a smaller external invoice blocks billing, exactly like the backend: a larger one
  // is the official document and the amount to collect, so it only warns (reauditoria 17/12).
  // The difference itself is explained once, by the invoice form below; the disabled button
  // points at that panel instead of repeating the same fact in a second one.
  // Billing is blocked in SENT while there is no registered external invoice, or while the
  // registered one is smaller than the assessed total (server rule; a larger one is the
  // official document and the amount to collect, reauditoria 17/12).
  const billingBlocked = closing?.state === 'SENT' && (!closing?.invoiceNumber || closing?.invoiceTotalCents == null || (closing?.differenceCents != null && closing.differenceCents < 0));
  const invoiceDiverges = closing?.state === 'DRAFT' && closing.contractId === contractId && closing.month === month
    && summary?.contractId === contractId && summary.month === month && summary.state === 'DRAFT'
    && Boolean(closing.invoiceNumber) && Number.isSafeInteger(invoiceCents) && Number.isSafeInteger(liveCents)
    && invoiceCents !== liveCents;
  // Scope setters are neutralized while the payment form owns this closing: changing client,
  // contract or month would unmount it with a pending or uncertain payment.
  const scopeShared = paymentLocked
    ? { ...shared, setClientId: () => {}, setContractId: () => {}, setMonth: () => {} }
    : shared;
  return (
    <section aria-labelledby="closing-title">
      <div className="module-head">
        <h1 id="closing-title">Fechamento</h1>
        <div className="flex items-center gap-3">
          <span>{month}</span>
          <HelpButton moduleId="closing" />
        </div>
      </div>
      <Scope shared={scopeShared} disabled={paymentLocked} describedBy={paymentLocked ? 'closing-payment-locked' : undefined} />
      {paymentLocked && <p id="closing-payment-locked" className="mb-4 inline-message inline-message--warn" role="status">Há um pagamento pendente ou não confirmado neste fechamento. Conclua, reenvie ou verifique a situação antes de trocar cliente, contrato ou mês, reabrir ou avançar.</p>}
      {progress && <p id="closing-progress" className="mb-4 inline-message inline-message--info" role="status">{progress}</p>}
      {!summary && !error && !progress && month && <Loading />}
      {summary && (
        <div className="grid items-start gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="panel p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{clientName} · {month}</h2>
              <span className={`status status-${shownState ?? 'NONE'}`} title={`Situação ${stateText}`}>{stateText}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-muted">Normal</dt><dd className="tabular">{hours(summary.totals.normalMinutes)}</dd></div>
              <div><dt className="text-xs text-muted">Extra</dt><dd className="tabular">{hours(summary.totals.extraMinutes)}</dd></div>
              <div><dt className="text-xs text-muted">Especial</dt><dd className="tabular">{hours(summary.totals.specialMinutes)}</dd></div>
              <div><dt className="text-xs text-muted">Total</dt><dd className="tabular font-semibold text-success">{brl(summary.totals.amountCents)}</dd></div>
            </dl>
            <BillingBreakdown breakdown={{ ...summary.breakdown, partsTotalCents: summary.partsTotalCents, parts: summary.parts }} total={summary.totals.amountCents} state={shownState} hasClosing={Boolean(closing)} onOpenEntries={() => shared.openModule('entries')} navigationLocked={paymentLocked} embedded />
            {invoiceDiverges && <p className="mt-4 inline-message inline-message--warn" role="status">O total atual ({brl(liveCents)}) difere da fatura registrada ({brl(invoiceCents)}). Confira os valores antes de reenviar.</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {!closing && <button className="btn btn-primary" type="button" data-support-target="closing-create" onClick={create} disabled={busy || paymentLocked} aria-describedby={progress ? 'closing-progress' : paymentLocked ? 'closing-payment-locked' : undefined}><BusyLabel busy={busy} busyText={progress || 'Criando rascunho…'}>Criar rascunho</BusyLabel></button>}
              {closing && next[closing.state] && <button className="btn btn-primary" type="button" data-support-target={closing.state==='DRAFT'?'closing-review':closing.state==='SENT'?'closing-bill':'closing-advance'} onClick={advance} disabled={busy || paymentLocked || billingBlocked} aria-describedby={billingBlocked ? 'closing-invoice-difference' : paymentLocked ? 'closing-payment-locked' : progress ? 'closing-progress' : undefined}><BusyLabel busy={busy} busyText={progress || 'Atualizando fechamento…'}>{advanceLabels[closing.state] ?? `Avançar para ${stateLabels[next[closing.state]] ?? next[closing.state]}`}</BusyLabel></button>}
              {closing && <button className="btn" type="button" data-support-target="closing-pdf" onClick={openPdf} disabled={pdfBusy}><BusyLabel busy={pdfBusy} busyText="Gerando PDF…">Abrir PDF A4</BusyLabel></button>}
              {closing && <button className="btn" type="button" data-support-explain="closing-pdf" onClick={downloadClosingPdf} disabled={pdfBusy}>Baixar PDF A4</button>}
              {message && <a data-support-target="closing-whatsapp" className="btn btn-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" title="Abre o WhatsApp com o resumo do mês para você revisar antes de enviar">Resumo para WhatsApp</a>}
            </div>
            <SaveFeedback feedback={save.feedback} />
            <SaveFeedback feedback={pdfSave.feedback} />
            <PdfBlockedMessage fallback={pdfFallback} onRetry={openPdf} />
            {closing && closing.state !== 'DRAFT' && (
              <form onSubmit={reopen} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <label className="field-cap flex-1 text-xs text-muted">Reabrir com motivo registrado<input className="field mt-1" required minLength={1} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
                <button data-support-target="closing-reopen" className="btn" type="submit" disabled={busy || paymentLocked}><BusyLabel busy={busy} busyText="Reabrindo…">Reabrir</BusyLabel></button>
              </form>
            )}
          </div>
          <div className="panel p-4">
            <h2 className="mb-2 text-sm font-semibold">Histórico do fechamento</h2>
            {!closing && <Empty>Ainda não há fechamento para este mês.</Empty>}
            {closing && <History detail={detail?.id === closing.id ? detail : null} error={detailError} onRetry={refreshDetail} />}
            <StatusHelp state={shownState} />
          </div>
        </div>
      )}
      {closing && (
        <div className="panel mt-4 p-4">
          <InvoiceForm
            key={`invoice-${closing.id}-${closing.invoiceNumber ?? 'none'}-${closing.invoiceTotalCents ?? 'none'}`}
            closing={closing}
            onSaved={invoiceSaved}
            differenceMessageId="closing-invoice-difference"
          />
        </div>
      )}
      {closing && (
        <div className="panel mt-4 p-4">
          {detail?.id === closing.id
            ? <PaymentForm
                closing={closing}
                detail={detail}
                client={activeClient}
                operationLocked={busy}
                onPaid={handlePaid}
                onRefresh={refreshDetail}
                onAddCnpj={addCnpj}
                onLockChange={handleLockChange}
              />
            : detailError
              ? <p className="inline-message inline-message--danger" role="alert">Não foi possível carregar o pagamento deste fechamento. Atualize a página e tente novamente.</p>
              : <div><Loading label="Carregando pagamento…" /><button data-support-target="closing-verify-payment" className="btn mt-3 text-xs" type="button" onClick={refreshDetail}>Tentar carregar o pagamento novamente</button></div>}
        </div>
      )}
    </section>
  );
}

function History({ detail, error, onRetry }) {
  if (error) return <div><p className="inline-message inline-message--danger" role="alert">{error}</p><button data-support-target="global-retry" className="btn mt-3 text-xs" type="button" onClick={onRetry}>Tentar novamente</button></div>;
  if (!detail) return <Loading label="Carregando histórico…" />;
  return (
    <ol className="space-y-2 text-xs">
      {detail.events.map((event, index) => (
        <li key={`${event.createdAt}-${index}`} className="history-event">
          <span className="history-dot" aria-hidden="true" />
          <span className="history-copy"><span className="font-semibold">{event.action === 'CREATE' ? 'Rascunho criado' : event.action === 'REOPEN' ? 'Fechamento reaberto' : event.action === 'PAYMENT' ? 'Pagamento registrado' : event.action === 'INVOICE_REGISTERED' ? 'Fatura registrada' : event.action === 'INVOICE_CORRECTED' ? 'Fatura corrigida' : 'Mudança de situação'}</span>{event.toState && !['INVOICE_REGISTERED', 'INVOICE_CORRECTED'].includes(event.action) ? <span className="history-transition">{event.fromState ? `${stateLabels[event.fromState] ?? event.fromState} → ` : ''}{stateLabels[event.toState] ?? event.toState}</span> : null}{event.actorName ? <span className="block text-muted">{event.actorName}</span> : null}{event.reason ? <span className="block text-muted">{event.reason}</span> : null}</span>
          <time className="tabular whitespace-nowrap text-muted" dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('pt-BR')}</time>
        </li>
      ))}
    </ol>
  );
}
