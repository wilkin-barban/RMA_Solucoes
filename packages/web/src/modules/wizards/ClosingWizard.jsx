import { useCallback, useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../../api.js';
import { ownsClosing as ownsClosingIdentity } from '../closingIdentity.js';
import { brl, hours } from '../../format.js';
import BrDateField from '../../components/BrDateField.jsx';
import WizardDialog from '../../components/WizardDialog.jsx';
import InvoiceForm, { InvoiceDifferenceMessage } from '../../components/InvoiceForm.jsx';
import PaymentForm from '../../components/PaymentForm.jsx';
import PdfBlockedMessage from '../../components/PdfBlockedMessage.jsx';
import { openPdfInNewTab } from '../../pdfWindow.js';

// PAID is intentionally absent: the paid state is only reachable through the validated payment
// endpoint, never by a plain status transition.
const transitions = { DRAFT: ['SENT', 'Enviar para conferência'], SENT: ['BILLED', 'Marcar como faturado'] };
const labels = { DRAFT: 'Rascunho', SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' };
// The invoice and payment panels belong to the billed phase only: DRAFT and SENT keep the plain
// transition they had before the payment slice. PAID keeps the panels so the recorded payment and
// the immutable invoice of a paid closing stay visible in the wizard.
const paymentStep = closing => closing?.state === 'BILLED' || closing?.state === 'PAID';
const invoiceKey = closing => `wizard-invoice-${closing.id}-${closing.invoiceNumber ?? 'none'}-${closing.invoiceTotalCents ?? 'none'}`;
// Fields the closing detail owns; a fresh read is the authority for them. The wizard mirrors the
// closing module with the same list, so a list row that still says BILLED can never authorize a
// payment for a closing the server already paid.
const detailFields = ['state', 'lockedAt', 'reopenedReason', 'invoiceNumber', 'invoiceTotalCents', 'invoiceIssuedAt', 'dueDate',
  'differenceCents', 'matchesTotal', 'paidAt', 'payerCnpj', 'pixReference', 'paidAmountCents'];
const closingFields = fresh => Object.fromEntries(detailFields.map(field => [field, fresh[field] ?? null]));

export default function ClosingWizard({ shared, onClose, onSuccess }) {
  const [step, setStep] = useState(1), [contractId, setContractId] = useState(shared.contractId), [month, setMonth] = useState(shared.month);
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0);
  // The durable history of the closing is a separate read: the wizard may only offer the manual
  // payment once the payments of this exact closing are known.
  const [detail, setDetail] = useState(null), [detailError, setDetailError] = useState('');
  // The form owns the exits while a payment is pending or its outcome is unresolved.
  const [paymentLocked, setPaymentLocked] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false), [pdfFallback, setPdfFallback] = useState(null);
  const detailToken = useRef(0);
  // Every registered invoice increments the generation: a detail read that started before a newer
  // save describes the previous invoice and must never be applied (R3-001).
  const saveGeneration = useRef(0);
  const closingRef = useRef(null);
  const selected = shared.contracts.find(item => item.id === contractId);
  const client = shared.clients.find(item => item.id === selected?.clientId);
  const closing = result?.closing ?? null;
  const billed = paymentStep(closing);
  closingRef.current = closing;

  useEffect(() => {
    let active = true;
    if (step !== 2 || !selected || !month) return () => { active = false; };
    setResult(null); setError('');
    Promise.all([api.closings(contractId), api.summary(contractId, month)]).then(([list, summary]) => {
      if (active) {
        if (!summary?.totals) setError('Resumo indisponível para este contrato e mês.');
        else setResult({ closing: list.find(item => item.month === month) ?? null, summary });
      }
    }).catch(problem => { if (active) setError(parameterError(problem)); });
    return () => { active = false; };
  }, [step, contractId, month, attempt]);

  // The billed step reads the durable detail of the closing it is about to pay. Only this read
  // (same token, no newer invoice save) may seed the payment panel, and only it may correct the
  // closing row: a read superseded by a newer invoice save is dropped entirely, so the merge below
  // can never restore superseded invoice fields (R3-001).
  useEffect(() => {
    if (step !== 3 || !closing?.id) return undefined;
    const id = closing.id;
    const token = ++detailToken.current;
    const generation = saveGeneration.current;
    setDetail(null); setDetailError('');
    api.closing(id).then(fresh => {
      if (token !== detailToken.current || generation !== saveGeneration.current) return;
      if (fresh?.id !== id) return;
      // The step row came from the closing list before this read: keep its state, invoice and
      // payment fields consistent with the durable detail, exactly like the closing module does.
      setResult(current => (current?.closing?.id === fresh.id ? { ...current, closing: { ...current.closing, ...closingFields(fresh) } } : current));
      setDetail(fresh);
    }).catch(problem => { if (token === detailToken.current) setDetailError(parameterError(problem)); });
    return () => { detailToken.current += 1; };
  }, [step, closing?.id, attempt]);

  // A refresh is a genuinely new read: the payment form may only end an uncertain outcome with a
  // detail it did not have before, so a superseded or failed read returns null and unlocks nothing.
  // The read that succeeds is also the authority for the closing row: a stale BILLED row whose
  // original attempt already committed must show PAID instead of another payable closing.
  const refreshDetail = useCallback(async () => {
    const id = closingRef.current?.id;
    if (!id) return null;
    const token = ++detailToken.current;
    const generation = saveGeneration.current;
    try {
      const fresh = await api.closing(id);
      if (token !== detailToken.current || generation !== saveGeneration.current) return null;
      if (closingRef.current?.id !== id || fresh?.id !== id) return null;
      setDetailError('');
      setDetail(fresh);
      setResult(current => (current?.closing?.id === fresh.id ? { ...current, closing: { ...current.closing, ...closingFields(fresh) } } : current));
      return fresh;
    } catch (problem) {
      if (token === detailToken.current) setDetailError(parameterError(problem));
      return null;
    }
  }, []);

  function addCnpj() {
    // The payment form never edits the client: it sends the operator to the client registry with
    // the same scope, exactly like the closing module does.
    if (client) shared.selectScope?.(client.id, contractId);
    shared.openModule?.('parameters');
  }

  const handleLockChange = useCallback(locked => setPaymentLocked(Boolean(locked)), []);
  // The form owns the exits of the wizard while a write is pending or its outcome is unresolved,
  // including the shell navigation behind the dialog: the app must never unmount this wizard
  // through the sidebar, the account module or a user logout before the payment is resolved.
  const reportPaymentLock = shared.onPaymentLock;
  useEffect(() => { reportPaymentLock?.(paymentLocked); }, [paymentLocked, reportPaymentLock]);
  useEffect(() => () => { reportPaymentLock?.(false); }, [reportPaymentLock]);
  const handlePaid = useCallback(outcome => {
    setResult(current => {
      if (!current?.closing || outcome?.id !== current.closing.id) return current;
      const payment = outcome.payment ?? {};
      return {
        ...current,
        closing: {
          ...current.closing,
          state: outcome.state ?? 'PAID',
          paidAt: payment.paidAt ?? current.closing.paidAt,
          payerCnpj: payment.payerCnpj ?? current.closing.payerCnpj,
          pixReference: payment.pixReference ?? current.closing.pixReference,
          paidAmountCents: payment.amountCents ?? current.closing.paidAmountCents
        }
      };
    });
    // The durable history is refreshed: the recorded payment must be visible, not only assumed.
    return refreshDetail();
  }, [refreshDetail]);

  // The identity of a closing is its row id under the contract and month it belongs to, never the
  // object instance: a detail read that completes while a save is in flight replaces the row
  // without changing which closing it is, so the successful response must still be applied
  // (R3-001). Leaving the scope, or a state change between the save and its response, is a
  // different closing state and drops the late response.
  const ownsClosing = row => ownsClosingIdentity(closingRef.current, row, { contractId, month });
  const invoiceSaved = (registered, saved) => {
    if (!ownsClosing(registered)) return;
    // One generation for one concern: the save supersedes every detail read that already started,
    // and the read token keeps governing which read is the newest one.
    saveGeneration.current += 1;
    setResult(current => (current?.closing && current.closing.id === registered.id ? { ...current, closing: { ...current.closing, ...saved } } : current));
  };

  async function pdf() {
    if (busy || paymentLocked || pdfBusy) return;
    setBusy(true); setPdfBusy(true); setPdfFallback(null); setError('');
    try {
      // Same shared path as the module: the tab is reserved inside the click, the PDF is validated,
      // and a blocked tab offers the download and a retry instead of silence (auditoria 17/12, H2).
      const opened = await openPdfInNewTab({ request: () => api.closingPdf(result.closing.id), filename: `fechamento-${month}.pdf` });
      if (opened.status === 'blocked') setPdfFallback(opened);
    } catch (problem) { setError(problem?.payload?.detail ?? parameterError(problem)); }
    finally { setBusy(false); setPdfBusy(false); }
  }

  async function next() {
    if (busy || paymentLocked) return;
    setError('');
    if (step === 1) {
      if (!selected || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return setError('Selecione um contrato e um mês válido.');
      setStep(2); return;
    }
    if (step === 2) { if (result) setStep(3); return; }
    if (!result || (result.closing && !transitions[result.closing.state])) return;
    setBusy(true);
    try {
      if (!result.closing) await api.createClosing({ contractId, month });
      else await api.transition(result.closing.id, transitions[result.closing.state][0]);
      shared.selectScope(selected.clientId, contractId); shared.setMonth(month); shared.refreshData(); onSuccess('Fechamento atualizado com sucesso.');
    } catch (problem) { setError(parameterError(problem)); }
    finally { setBusy(false); }
  }

  const back = () => { if (busy || paymentLocked) return; setError(''); setStep(step - 1); };
  // While the payment form owns this closing the dialog is busy for every exit: Cancelar and
  // Voltar are disabled, Escape and the backdrop are ignored, and no next action is offered.
  const blocked = busy || paymentLocked;
  // Billing is blocked in SENT while there is no registered external invoice, or while the
  // registered one is smaller than the assessed total, exactly like the backend and the
  // closing module: a larger one is the official document and the amount to collect
  // (reauditoria 17/12).
  const billingBlocked = closing?.state === 'SENT' && (!closing?.invoiceNumber || closing?.invoiceTotalCents == null || (closing?.differenceCents != null && closing.differenceCents < 0));
  const canAdvance = !(step === 3 && closing && !transitions[closing.state]) && !paymentLocked;
  const detailReady = Boolean(closing) && detail?.id === closing.id;
  return <WizardDialog title="Fechamento assistido" subtitle="Confira o mês e execute a próxima ação disponível." step={step} busy={blocked} error={error} onClose={onClose} onBack={back} onNext={canAdvance ? next : undefined} nextDisabled={(step === 2 && !result) || (step === 3 && billingBlocked)} nextDescribedBy={step === 3 && billingBlocked ? 'wizard-invoice-difference' : undefined} nextLabel={step === 3 ? closing ? transitions[closing.state]?.[1] : 'Criar rascunho' : undefined}>
    {paymentLocked && <p className="mb-3 inline-message inline-message--warn" role="status">Há um pagamento pendente ou não confirmado neste fechamento. Verifique ou libere o registro antes de fechar o assistente.</p>}
    {step === 1 && <div className="wizard-grid"><label className="wizard-label">Contrato<select className="field mt-1" value={contractId} onChange={event => setContractId(event.target.value)}><option value="" disabled hidden>Selecione</option>{shared.contracts.map(item => <option key={item.id} value={item.id}>{shared.clients.find(c => c.id === item.clientId)?.name ?? 'Cliente'} · {item.id.slice(0, 8)}</option>)}</select></label><div className="wizard-label"><BrDateField kind="month" id="wizard-month" label="Mês" value={month} onChange={setMonth} /></div></div>}
    {step === 2 && <>{!result && !error && <p>Carregando resumo…</p>}{error && <button data-support-explain="global-retry" type="button" className="btn" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>}{result && <><p><strong>{client?.name ?? 'Cliente'}</strong> · {month}</p><p>Situação: {closing ? labels[closing.state] ?? closing.state : 'Sem fechamento'}</p><dl className="wizard-totals">{[['Normal', hours(result.summary.totals.normalMinutes)], ['Extra', hours(result.summary.totals.extraMinutes)], ['Especial', hours(result.summary.totals.specialMinutes)], ['Total', brl(result.summary.totals.amountCents)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>}</>}
    {step === 3 && <><p>{closing ? `Situação atual: ${labels[closing.state] ?? closing.state}.` : 'Ainda não existe fechamento para este mês.'}</p>
      {billed
        ? <>
            {/* H43: a paid month has no pending step. The generic registration instruction only
                describes the billed work that is still missing, so it gives way to the state.
                The recorded invoice and payment stay below, readonly. */}
            <p>{closing.state === 'PAID' ? 'Este mês já está pago. Não há próxima ação.' : 'Registre a fatura externa e depois o pagamento manual recebido. Cada etapa só é liberada depois da anterior.'}</p>
            <div className="mt-3 rounded-lg border border-line-soft bg-field p-3"><InvoiceForm key={invoiceKey(closing)} closing={closing} onSaved={invoiceSaved} /></div>
            <div className="mt-3 rounded-lg border border-line-soft bg-field p-3">
              {detailReady
                ? <PaymentForm closing={closing} detail={detail} client={client} operationLocked={busy} onPaid={handlePaid} onRefresh={refreshDetail} onAddCnpj={addCnpj} onLockChange={handleLockChange} />
                : detailError
                  ? <div><p className="inline-message inline-message--danger" role="alert">Não foi possível carregar o pagamento deste fechamento. Nenhum pagamento será registrado sem o histórico deste fechamento.</p><button data-support-explain="closing-verify-payment" className="btn mt-2 text-xs" type="button" onClick={() => setAttempt(value => value + 1)}>Tentar carregar o pagamento novamente</button></div>
                  : <div><p className="inline-message inline-message--info" role="status">Carregando o pagamento…</p><button data-support-explain="closing-verify-payment" className="btn mt-2 text-xs" type="button" onClick={() => setAttempt(value => value + 1)}>Tentar carregar o pagamento novamente</button></div>}
            </div>
          </>
        : <><p>{closing?.state === 'PAID' ? 'Este fechamento já foi pago.' : closing && !transitions[closing.state] ? 'Não há ação disponível para esta situação.' : `Próxima ação: ${closing ? transitions[closing.state][1] : 'Criar rascunho'}.`}</p>{closing?.state === 'SENT' && <InvoiceDifferenceMessage closing={closing} id="wizard-invoice-difference" className="mt-3" correctInModule />}</>}
      {closing && <button data-support-explain="closing-pdf" type="button" className="btn mt-3" disabled={blocked} onClick={pdf}>{pdfBusy ? 'Gerando PDF…' : 'Abrir PDF'}</button>}
      <PdfBlockedMessage fallback={pdfFallback} onRetry={pdf} />
    </>}
  </WizardDialog>;
}
