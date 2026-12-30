import { useEffect, useRef, useState } from 'react';
import { api, normalizePixReference, notePendingPaymentReference, parseAmountCents, paymentError, paymentVerificationRequired, registerLockedPayment, settlePaymentVerification, formatCnpj, normalizeCnpj, validCnpj } from '../api.js';
import { brl, dateBR, parseBrlCents, roundCostInput, settleCostInput } from '../format.js';
import BrMoneyField from './BrMoneyField.jsx';
import BrDateField from './BrDateField.jsx';
import { localIsoDate } from '../api.js';

/**
 * Manual payment component (slice 3 of the payment UI), hosted by
 * `modules/Closing.jsx`: the closing screen renders it while a closing is
 * BILLED and owns the payment workflow; this component stays reusable by
 * tests and any future host. The host contract is:
 *
 * - `closing`: the closing row (`id`, `state`, invoice fields, paid_* summary).
 * - `detail`: the closing detail (`payments`, `previousPaymentId`, `paymentHistoryStatus`,
 *   `pendingPaymentId`, `pendingPayment`).
 * - `client`: the client of the closing contract; its CNPJ authorizes the manual payment.
 * - `onRefresh`: must return a promise of a **new** closing detail read after the call, or a
 *   falsy value when the read failed. Never pass a cached or already resolved value, and never
 *   the detail object already handed in: only a new, authorizable read may end an uncertain
 *   outcome.
 * - `onLockChange`: emitted with `true` while a write is pending or the outcome is
 *   unresolved, so the host blocks unmount, navigation, scope change and reopening.
 * - `onPaid`: emitted with the API result of a recorded payment.
 * - `onAddCnpj`: emitted when the client CNPJ must be completed before paying.
 * - `operationLocked`: `true` while the host runs another operation on this closing.
 */
const sourceLabels = {
  MANUAL: 'Manual',
  LEGACY_PAID: 'LEGACY_PAID · legado com baixa registrada',
  LEGACY_AMBIGUOUS: 'LEGACY_AMBIGUOUS · legado com origem ambígua'
};
const sourceClass = {
  MANUAL: 'text-success',
  LEGACY_PAID: 'text-warn',
  LEGACY_AMBIGUOUS: 'text-danger-text'
};
// History states the API can authorize a payment from. Anything else stays fail-closed.
const usableHistory = new Set(['ok', 'pending_capture']);
// The operator often types the reference already carrying its «PIX» prefix (that is how the
// receipt names it), so printing «PIX {reference}» over it duplicated the word («PIXPIX…»).
// The prefix is only added when the reference does not already start with it.
export const pixReferenceLabel = reference => {
  const text = String(reference ?? '').trim();
  if (!text) return null;
  return /^pix/i.test(text) ? text : `PIX ${text}`;
};
// A server failure, timeout or lost connection leaves the outcome uncertain. A 4xx is a
// deterministic rejection and never recorded a payment.
const uncertainStatus = status => typeof status !== 'number' || status >= 500 || [408, 425, 429].includes(status);
// A verification may only unlock on a read the component can trust: a new object (the detail
// already handed in cannot be newer than itself), the same closing, and a history state the
// API can authorize from. A stale or incomplete read unlocks nothing.
const usableVerification = (fresh, closingId, currentDetail, propDetail) => Boolean(fresh)
  && typeof fresh === 'object'
  && fresh !== currentDetail
  && fresh !== propDetail
  && fresh.id === closingId
  && Array.isArray(fresh.payments)
  && usableHistory.has(fresh.paymentHistoryStatus);

function PaymentRecord({ payment }) {
  return (
    <li className="rounded-lg border border-line-soft bg-field p-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`font-semibold ${sourceClass[payment.source] ?? 'text-soft'}`}>{sourceLabels[payment.source] ?? payment.source ?? 'Origem não informada'}</span>
        <span className="tabular text-text">{payment.amountCents == null ? 'Valor não registrado' : brl(payment.amountCents)}</span>
        {payment.pixReference && <span className="text-muted">{pixReferenceLabel(payment.pixReference)}</span>}
        {payment.paidAt && <time className="tabular text-muted" dateTime={payment.paidAt}>{dateBR(payment.paidAt)}</time>}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-muted">
        {payment.payerCnpj && <span>Pagador {formatCnpj(payment.payerCnpj)}</span>}
        {payment.invoiceNumber && <span>Fatura {payment.invoiceNumber}{payment.invoiceTotalCents != null ? ` · ${brl(payment.invoiceTotalCents)}` : ''}</span>}
        {payment.note && <span className="w-full">{payment.note}</span>}
      </div>
    </li>
  );
}

export default function PaymentForm({ closing, detail, client, onPaid, onRefresh, onAddCnpj, onLockChange, operationLocked }) {
  // Only a detail that belongs to the current closing may seed the live history: a host that
  // switches closing before delivering its own detail must never leak the previous history.
  // Identity is required (no id-less acceptance) and membership is rechecked during render, so the
  // intermediate render before effects cannot display the previous closing history either.
  const belongsToClosing = value => Boolean(value) && typeof closing?.id === 'string' && value.id === closing.id;
  const [liveDetail, setLiveDetail] = useState(() => (belongsToClosing(detail) ? detail : null));
  useEffect(() => {
    setLiveDetail(belongsToClosing(detail) ? detail : null);
  }, [detail, closing?.id]);

  const visibleDetail = belongsToClosing(liveDetail) ? liveDetail : (belongsToClosing(detail) ? detail : null);
  const payments = visibleDetail?.payments ?? [];
  const historyStatus = visibleDetail?.paymentHistoryStatus;
  const pendingCapture = historyStatus === 'pending_capture';
  // The API already includes the preview in `payments`; for pending capture it is the pending
  // record itself, never a prior payment to confirm. Show it once, from `pendingPayment`.
  const pendingPreview = pendingCapture ? (visibleDetail?.pendingPayment ?? null) : null;
  const storedPayments = pendingCapture ? [] : payments;
  const hasHistory = storedPayments.length > 0;
  // The allocator reserves the pending id server-side; only that id can capture the evidence atomically.
  const pendingPaymentId = pendingCapture ? (visibleDetail?.pendingPaymentId ?? null) : null;
  const pendingSafe = Boolean(pendingPaymentId) && Boolean(pendingPreview);
  const historyReady = historyStatus === 'ok';
  const historyBlocked = !historyReady && !pendingSafe;
  const currentState = (visibleDetail !== detail && visibleDetail?.state) ? visibleDetail.state : closing?.state;
  // R4-001: a navigation escape unmounts this form while the payment is still pending or
  // uncertain. That requirement survives the unmount in the API registry, so a form reopened for
  // the same closing starts gated: it stays non-submittable until a genuinely new server read.
  // A PAID read already resolves the outcome (the form is hidden either way), so it only settles
  // the requirement without authorizing anything. The durable detail is preferred over the host
  // row because the list can still describe the previous state during the first render after a
  // reload.
  const resolvedState = visibleDetail?.state ?? closing?.state;
  const escapedVerification = paymentVerificationRequired(closing?.id) && resolvedState !== 'PAID';
  const clientDigits = normalizeCnpj(client?.cnpj);
  const cnpjComplete = validCnpj(clientDigits);
  const invoiceReady = Boolean(closing?.invoiceNumber) && closing?.invoiceTotalCents != null;
  const invoiceMismatch = invoiceReady && closing?.differenceCents != null && closing.differenceCents < 0;

  const [amount, setAmount] = useState('');
  const [payerCnpj, setPayerCnpj] = useState('');
  const [pixReference, setPixReference] = useState('');
  // OBS-05: the money may arrive on a day other than the one the operator types it in.
  const [paidDate, setPaidDate] = useState(() => localIsoDate());
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pendingConfirmed, setPendingConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [gate, setGate] = useState(() => (escapedVerification
    ? { kind: 'verify', escaped: true, loading: false, failed: false, payload: null }
    : null));
  const inFlight = useRef(false);
  const verification = useRef(0);
  const mounted = useRef(true);
  const historySignature = storedPayments.map(payment => `${payment.id}:${payment.source}`).join('|');
  const previousHistory = useRef(historySignature);
  const previousPendingId = useRef(pendingPaymentId);
  // A typed proof belongs to the closing (and state) it was typed for. A host that switches
  // closing before unmounting this form must never carry the previous values over.
  const closingSignature = `${closing?.id ?? ''}|${closing?.state ?? ''}`;
  const previousClosing = useRef(closingSignature);

  // A response is only useful for the instance that started it: after unmount no late read
  // may change state, unlock a payment or emit another lock for the host.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      verification.current += 1;
    };
  }, []);

  // Any history change invalidates a confirmation the human gave for the old history.
  useEffect(() => {
    if (previousHistory.current === historySignature) return;
    previousHistory.current = historySignature;
    setConfirmed(false);
    setPendingConfirmed(false);
  }, [historySignature]);
  useEffect(() => {
    if (previousPendingId.current === pendingPaymentId) return;
    previousPendingId.current = pendingPaymentId;
    setPendingConfirmed(false);
  }, [pendingPaymentId]);
  useEffect(() => {
    if (previousClosing.current === closingSignature) return;
    previousClosing.current = closingSignature;
    setAmount('');
    setPayerCnpj('');
    setPixReference('');
    setNote('');
    setConfirmed(false);
    setPendingConfirmed(false);
  }, [closingSignature]);
  // A recorded outcome must not trap the closing forever: once a later detail or closing state
  // makes a new payment authorizable again, the gate clears instead of staying in the way.
  useEffect(() => {
    if (gate?.kind !== 'recorded' || currentState !== 'BILLED' || (!historyReady && !pendingSafe)) return;
    setGate(null);
    setNotice('');
  }, [gate, currentState, historyReady, pendingSafe]);

  // A pending request or an unresolved uncertainty must block navigation that would unmount this form.
  // A recorded result is already resolved, so it no longer needs to trap the surrounding host.
  const navigationLocked = busy || (Boolean(gate) && gate.kind !== 'recorded');
  useEffect(() => { onLockChange?.(navigationLocked); }, [navigationLocked, onLockChange]);
  useEffect(() => () => { onLockChange?.(false); }, [onLockChange]);
  // The shell escape must know which closing was locked in order to require a fresh verification
  // when it is opened again. The registration is cleared on unmount, but the verification
  // requirement set by the escape is kept in the API registry.
  useEffect(() => {
    if (!closing?.id || !navigationLocked) return undefined;
    registerLockedPayment(closing.id, true);
    return () => registerLockedPayment(closing.id, false);
  }, [closing?.id, navigationLocked]);
  useEffect(() => {
    if (!paymentVerificationRequired(closing?.id) || resolvedState !== 'PAID') return;
    settlePaymentVerification(closing?.id);
    // A PAID closing hides the form either way; an escaped gate must not outlive the requirement
    // it was standing for when a late read resolves the outcome as recorded.
    setGate(current => (current?.escaped ? null : current));
  }, [closing?.id, resolvedState]);

  async function verify(currentGate) {
    const token = verification.current + 1;
    verification.current = token;
    const closingId = closing?.id;
    if (currentGate.kind !== 'refresh') setError('');
    setGate({ ...currentGate, loading: true, failed: false });
    let fresh = null;
    try {
      fresh = await onRefresh?.();
    } catch {
      fresh = null;
    }
    if (!mounted.current || verification.current !== token) return;
    if (!usableVerification(fresh, closingId, liveDetail, detail)) {
      if (currentGate.kind !== 'refresh') setError('');
      setGate({ ...currentGate, loading: false, failed: true });
      return;
    }
    setLiveDetail(fresh);
    if (currentGate.escaped) {
      // The escape is only released by a new read the component can trust. It never sends a
      // payment and never claims the original attempt was refused: the warning keeps stating that
      // it may still commit, and the server keeps the single-payment rule as the authority.
      settlePaymentVerification(closingId);
      setConfirmed(false);
      setPendingConfirmed(false);
      setError('');
      setGate(null);
      setNotice(fresh.state && fresh.state !== 'BILLED'
        ? 'A situação foi lida do servidor: o fechamento não está mais faturado. Nenhum novo pagamento foi enviado.'
        : 'Situação verificada no servidor. Nenhum novo pagamento foi enviado. A tentativa anterior pode ainda ser concluída depois desta leitura: o servidor aceita um único pagamento por fechamento. Revise os dados antes de registrar um novo comprovante.');
      return;
    }
    if (currentGate.kind === 'refresh') {
      setConfirmed(false);
      setPendingConfirmed(false);
      setError('');
      const freshPendingSafe = fresh.paymentHistoryStatus !== 'pending_capture' || (Boolean(fresh.pendingPaymentId) && Boolean(fresh.pendingPayment));
      setNotice(fresh.state && fresh.state !== 'BILLED'
        ? 'Histórico de pagamentos atualizado. O fechamento não está mais faturado.'
        : !freshPendingSafe
          ? 'Histórico de pagamentos atualizado.'
          : 'Histórico de pagamentos atualizado. Revise os registros acima e confirme novamente antes de registrar.');
      setGate(null);
      return;
    }
    const reference = normalizePixReference(currentGate.payload?.pixReference ?? currentGate.pixReference);
    const expectedAmount = currentGate.payload?.amountCents;
    const expectedPayer = normalizeCnpj(currentGate.payload?.payerCnpj);
    const matchingReference = Boolean(reference)
      ? fresh.payments.filter(payment => normalizePixReference(payment.pixReference) === reference)
      : [];
    const recorded = Number.isSafeInteger(expectedAmount)
      && expectedPayer.length === 14
      && matchingReference.some(payment => payment.amountCents === expectedAmount && normalizeCnpj(payment.payerCnpj) === expectedPayer);
    const referenceConflict = !recorded && matchingReference.length > 0;
    setConfirmed(false);
    setPendingConfirmed(false);
    if (recorded) {
      setError('');
      setGate({ kind: 'recorded' });
      setNotice('Pagamento confirmado no servidor. O valor foi localizado no histórico de pagamentos.');
      return;
    }
    if (referenceConflict) {
      setError('');
      setNotice('');
      setGate({ ...currentGate, payload: currentGate.payload, loading: false, failed: false, absent: false, duplicate: false, notBilled: false, conflict: true, rejected: false });
      return;
    }
    // A read that does not contain the payment is NOT proof that it was never recorded: the
    // original request may still be committing. Never reopen a free new payment from it.
    if (fresh.state !== 'BILLED') {
      setError('');
      setGate({ ...currentGate, payload: currentGate.payload, loading: false, failed: false, absent: false, duplicate: false, notBilled: true, conflict: false, rejected: false });
      return;
    }
    // A deterministic refusal of the identical resend can never be fixed by repeating the same
    // payload, so the verified absence of the payment is the only supported way out (R4-001).
    // Never offer that payload again and never unlock silently: the operator must release a new
    // registration explicitly.
    if (currentGate.rejected) {
      setError('');
      setGate({ ...currentGate, payload: currentGate.payload, loading: false, failed: false, absent: false, duplicate: false, notBilled: false, conflict: false, rejected: false, release: true });
      return;
    }
    setError('');
    setGate({ ...currentGate, payload: currentGate.payload, loading: false, failed: false, absent: true, duplicate: false, notBilled: false, conflict: false, rejected: false });
  }

  async function resendSame() {
    if (inFlight.current || !gate?.payload || operationLocked) return;
    inFlight.current = true;
    onLockChange?.(true);
    setBusy(true);
    try {
      // Only the closing id and the normalized reference are kept by the escape registry, so a
      // sign-out during this write can still require a fresh verification without any proof data.
      notePendingPaymentReference(closing.id, gate.payload?.pixReference);
      const result = await api.payClosing(closing.id, gate.payload);
      if (!mounted.current) return;
      setAmount('');
      setPayerCnpj('');
      setPixReference('');
      setNote('');
      setConfirmed(false);
      setPendingConfirmed(false);
      setGate(null);
      setNotice('');
      setError('');
      onPaid?.(result);
    } catch (problem) {
      if (!mounted.current) return;
      const code = problem?.payload?.error ?? problem?.message;
      if (code === 'pix_reference_reused') {
        setError(paymentError(problem));
        setGate({ ...gate, loading: false, failed: false, absent: false, duplicate: true, notBilled: false, conflict: false });
      } else if (uncertainStatus(problem?.status)) {
        setError('');
        setGate({ ...gate, loading: false, failed: false, absent: false, duplicate: false, conflict: false });
      } else {
        // A deterministic rejection can never be fixed by repeating the same payload; the
        // gate must offer a verification/escape action instead of a blind resend.
        setError(paymentError(problem));
        setGate({ ...gate, loading: false, failed: false, absent: false, duplicate: false, conflict: false, rejected: true });
      }
    } finally {
      if (mounted.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  // The verified refusal ends the gate only through this explicit action: the refused proof is
  // discarded, nothing is sent, and the host is released because the human chose to start over.
  // The client cannot prove the original attempt is terminal, so the message states what the
  // server enforces instead: one payment per closing, whatever arrives twice is refused.
  function releaseRegistration() {
    if (busy || operationLocked) return;
    setGate(null);
    setError('');
    setAmount('');
    setPayerCnpj('');
    setPixReference('');
    setNote('');
    setConfirmed(false);
    setPendingConfirmed(false);
    setNotice('O registro anterior foi recusado e a situação foi verificada no servidor. A tentativa original pode ainda estar em processamento: o servidor aceita um único pagamento por fechamento e recusará uma segunda baixa. Informe novamente os dados do comprovante para registrar um novo pagamento.');
  }

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || gate || operationLocked) return;
    // R3-H06: the amount is typed money, so it reads the pt-BR comma and only ever yields whole cents.
    // Submitting also settles the field: 200.00 typed and sent with Enter is shown back as
    // 200,00 after a rejection, the amount that was actually read (auditoria 17/12, H1).
    const settledAmount = settleCostInput(amount);
    if (settledAmount !== amount) setAmount(settledAmount);
    const amountCents = parseBrlCents(settledAmount);
    if (amountCents === null) { setError('Informe o valor recebido em reais, com até duas casas decimais.'); return; }
    const payer = payerCnpj.trim();
    if (!payer) { setError('Informe o CNPJ do pagador.'); return; }
    if (!validCnpj(payer)) {
      setError('Informe um CNPJ de pagador válido: 12 posições com dígitos ou letras e os 2 dígitos verificadores numéricos corretos.');
      return;
    }
    const reference = pixReference.trim();
    if (!reference) { setError('Informe a referência PIX única do recebimento.'); return; }
    if (hasHistory && !confirmed) {
      setError('Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento.');
      return;
    }
    if (pendingSafe && !pendingConfirmed) {
      setError('Confirme o pagamento legado pendente antes de registrar um novo pagamento.');
      return;
    }
    const previousPaymentId = pendingSafe ? pendingPaymentId : hasHistory ? visibleDetail?.previousPaymentId ?? storedPayments.at(-1)?.id ?? null : null;
    inFlight.current = true;
    onLockChange?.(true);
    setBusy(true);
    setError('');
    try {
      notePendingPaymentReference(closing.id, reference);
      const result = await api.payClosing(closing.id, {
        amountCents,
        payerCnpj: payer,
        pixReference: reference,
        ...(paidDate ? { paidAt: paidDate } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(previousPaymentId ? { previousPaymentId } : {})
      });
      if (!mounted.current) return;
      setAmount('');
      setPayerCnpj('');
      setPixReference('');
      setNote('');
      setConfirmed(false);
      setPendingConfirmed(false);
      setGate(null);
      setNotice('');
      onPaid?.(result);
    } catch (problem) {
      if (!mounted.current) return;
      const code = problem?.payload?.error ?? problem?.message;
      if (code === 'repayment_confirmation_required') {
        setConfirmed(false);
        setPendingConfirmed(false);
        setNotice('');
        setError(paymentError(problem));
        onLockChange?.(true);
        const nextGate = { kind: 'refresh', loading: false, failed: false };
        setGate(nextGate);
        await verify(nextGate);
      } else if (uncertainStatus(problem?.status)) {
        // The outcome is unknown: never retry automatically and never allow a second payment
        // until the human asks the server for the current state.
        setError('');
        setNotice('');
        onLockChange?.(true);
        setGate({ kind: 'verify', pixReference: reference, loading: false, failed: false, payload: {
          amountCents,
          payerCnpj: payer,
          pixReference: reference,
          ...(paidDate ? { paidAt: paidDate } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(previousPaymentId ? { previousPaymentId } : {})
        } });
      } else {
        setError(paymentError(problem));
      }
    } finally {
      if (mounted.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section aria-labelledby="payment-section-title">
      <h3 id="payment-section-title" className="text-sm font-semibold text-text">Pagamento manual</h3>
      {hasHistory && <ol aria-label="Histórico de pagamentos" className="mt-2 space-y-2 text-xs">{storedPayments.map(payment => <PaymentRecord key={payment.id} payment={payment} />)}</ol>}
      {pendingPreview && (
        <ul aria-label="Pagamento legado aguardando registro" className="mt-2 space-y-2 text-xs">
          <PaymentRecord payment={pendingPreview} />
        </ul>
      )}
      {pendingCapture && pendingSafe && (
        <p className="mt-2 inline-message inline-message--warn" role="status">Há um pagamento legado pendente de registro. Confirme abaixo para registrá-lo atomicamente junto com este pagamento.</p>
      )}
      {pendingCapture && !pendingSafe && (
        <p className="mt-2 inline-message inline-message--danger" role="alert">Existe um pagamento legado pendente sem identificador seguro de registro. Nenhuma alteração foi feita e o pagamento manual está bloqueado. Informe esta situação ao suporte com o contrato e o mês.</p>
      )}
      {historyStatus === 'reservation_conflict' && (
        <p className="mt-2 inline-message inline-message--danger" role="alert">O histórico de pagamentos deste fechamento está inconsistente (conflito de identificadores). Nenhuma alteração foi feita e o pagamento manual está bloqueado até a regularização. Informe esta situação ao suporte com o contrato e o mês.</p>
      )}
      {!historyReady && !pendingCapture && historyStatus !== 'reservation_conflict' && (
        <p className="mt-2 inline-message inline-message--danger" role="alert">Não foi possível verificar o histórico de pagamentos. O pagamento manual está bloqueado; atualize o fechamento antes de tentar novamente.</p>
      )}
      {gate && (
        <div className="mt-2 inline-message inline-message--warn" role="alert">
          {gate.loading
            ? (gate.kind === 'refresh' ? 'Atualizando o histórico de pagamentos antes de uma nova confirmação…' : 'Verificando a situação do pagamento no servidor…')
            : gate.failed
              ? 'A verificação retornou uma leitura desatualizada ou incompleta do fechamento. Nenhum pagamento pode ser enviado até uma nova verificação.'
              : gate.kind === 'refresh'
                ? 'O histórico de pagamentos precisa ser atualizado antes de uma nova confirmação.'
                : gate.escaped
                  ? 'A situação do pagamento anterior ainda não foi verificada desde que você saiu do módulo. Nenhum pagamento pode ser enviado até uma nova leitura do servidor.'
                  : gate.kind === 'recorded'
                  ? 'Pagamento localizado no histórico; o fechamento precisa ser atualizado antes de qualquer nova ação.'
                  : gate.conflict
                    ? 'Esta referência PIX já foi usada em outro registro do histórico com valor ou pagador diferente e não confirma esta tentativa. Nenhuma nova tentativa será enviada; faça uma nova verificação ou acione o suporte com o contrato e o mês.'
                    : gate.release
                      ? 'A situação foi verificada no servidor: o reenvio do mesmo pagamento foi recusado e ele não consta nesta leitura do histórico. Este comprovante não será enviado novamente. A tentativa original pode ainda estar em processamento: o servidor aceita um único pagamento por fechamento e recusará uma segunda baixa. Libere um novo registro para digitar os dados corretos.'
                      : gate.rejected
                      ? 'O reenvio do mesmo pagamento foi recusado pelo servidor e não será repetido automaticamente. Verifique a situação no servidor antes de qualquer nova ação.'
                      : gate.notBilled
                      ? 'O pagamento anterior não foi localizado no servidor e o fechamento não está mais faturado. Nenhuma nova tentativa será enviada; informe o suporte com o contrato e o mês.'
                      : gate.duplicate
                        ? 'O pagamento anterior pode ainda estar em processamento. A referência já foi usada no servidor; verifique a situação antes de qualquer outra ação.'
                        : gate.absent
                          ? 'O pagamento anterior pode ainda estar em processamento: esta leitura não confirma que ele foi registrado nem que não foi. Nenhum pagamento diferente será aceito; se necessário, reenvie exatamente o mesmo pagamento.'
                          : 'Não foi possível confirmar se o pagamento foi registrado. Nenhuma nova tentativa de pagamento será enviada até que a situação seja verificada no servidor.'}
          {(gate.absent || gate.duplicate) && gate.payload && (
            <p className="mt-2 tabular">Pagamento enviado · {brl(gate.payload.amountCents)} · {pixReferenceLabel(gate.payload.pixReference)}</p>
          )}
          {gate.escaped && !gate.loading && (
            <p className="mt-2">A tentativa anterior pode ainda ser concluída pelo servidor: uma leitura sem o pagamento não prova que ele não será registrado depois. O servidor aceita um único pagamento por fechamento e recusará uma segunda baixa.</p>
          )}
          {gate.conflict && gate.payload && (
            <p className="mt-2 tabular">Tentativa enviada · {brl(gate.payload.amountCents)} · {pixReferenceLabel(gate.payload.pixReference)} · pagador {formatCnpj(gate.payload.payerCnpj)}</p>
          )}
          {gate.kind !== 'recorded' && !gate.loading && (
            gate.release
              ? <button data-support-target="closing-release-payment" type="button" className="btn mt-2 text-xs" onClick={releaseRegistration} disabled={busy || Boolean(operationLocked)}>Liberar novo registro</button>
              : gate.absent && !gate.duplicate
                ? <button data-support-target="closing-resend-payment" type="button" className="btn mt-2 text-xs" onClick={resendSame} disabled={busy || Boolean(operationLocked)}>Reenviar o mesmo pagamento</button>
                : <button data-support-target="closing-verify-payment" type="button" className="btn mt-2 text-xs" onClick={() => verify(gate)}>{gate.failed ? 'Tentar verificar novamente' : gate.kind === 'refresh' ? 'Tentar atualizar o histórico' : (gate.notBilled || gate.conflict) ? 'Verificar situação novamente' : 'Verificar situação agora'}</button>
          )}
        </div>
      )}
      {notice && <p className="mt-2 inline-message inline-message--warn" role="status">{notice}</p>}
      {closing?.state === 'PAID' && (
        <p className="mt-2 text-sm leading-relaxed text-soft">
          Pagamento registrado{closing.paidAt ? ` em ${dateBR(closing.paidAt)}` : ''} · {brl(closing.paidAmountCents)} · {pixReferenceLabel(closing.pixReference) ?? '—'} · pagador {formatCnpj(closing.payerCnpj) || '—'}
        </p>
      )}
      {!historyBlocked && !gate && closing?.state !== 'PAID' && (
        currentState !== 'BILLED'
          ? <p className="mt-2 text-sm leading-relaxed text-soft">O pagamento só pode ser registrado quando o fechamento estiver faturado.</p>
          : !invoiceReady
            ? <p className="mt-2 inline-message inline-message--warn" role="status">Registre a fatura externa antes de registrar o pagamento.</p>
            : invoiceMismatch
              ? <p className="mt-2 inline-message inline-message--danger" role="alert">Pagamento bloqueado: a fatura externa está abaixo do total apurado e falta valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, antes de registrar o pagamento.</p>
            : !cnpjComplete
              ? <div className="mt-2 text-xs leading-relaxed text-warn">
                  <p className="inline-message inline-message--warn" role="status">{clientDigits ? 'O CNPJ do cliente é inválido. Corrija o cadastro antes de registrar o pagamento.' : 'Complete o CNPJ do cliente antes de registrar o pagamento.'}</p>
                  {onAddCnpj && <button data-support-target="closing-add-cnpj" className="btn mt-2 text-xs" type="button" onClick={onAddCnpj}>{clientDigits ? 'Corrigir CNPJ do cliente' : 'Adicionar CNPJ do cliente'}</button>}
                </div>
              : <form onSubmit={submit} className="mt-2 grid items-end gap-2 sm:grid-cols-2">
                  {operationLocked && <p className="sm:col-span-2 inline-message inline-message--warn" role="status">Aguarde a conclusão da operação em andamento neste fechamento antes de registrar o pagamento.</p>}
                  <label className="min-w-0 text-xs text-muted">Valor recebido (R$)
                    <BrMoneyField id="payment-amount" className="field mt-1 tabular" required value={amount} onChange={setAmount} onBlur={() => setAmount(roundCostInput(settleCostInput(amount)))} />
                  </label>
                  <label className="min-w-0 text-xs text-muted">CNPJ do pagador
                    <input id="payment-payer-cnpj" className="field mt-1" required name="payerCnpj" maxLength={18} autoCapitalize="characters" placeholder="00.000.000/0000-00" value={payerCnpj} onChange={event => setPayerCnpj(event.target.value)} />
                  </label>
                  <BrDateField id="payment-date" label="Data do recebimento" value={paidDate} onChange={setPaidDate} inputClassName="field mt-1 tabular" />
                  <label className="min-w-0 text-xs text-muted">Referência PIX (única)
                    <input id="payment-pix-reference" className="field mt-1" required maxLength={200} value={pixReference} onChange={event => setPixReference(event.target.value)} />
                    <span className="mt-1 block">Informe a referência do comprovante</span>
                  </label>
                  <label className="min-w-0 text-xs text-muted">Observação (opcional)
                    <input id="payment-note" className="field mt-1" maxLength={500} value={note} onChange={event => setNote(event.target.value)} />
                  </label>
                  <p className="text-sm leading-relaxed text-soft sm:col-span-2">Fatura registrada: {brl(closing.invoiceTotalCents)} · CNPJ do cliente: {formatCnpj(clientDigits) || '—'}. Informe abaixo o valor e o CNPJ exatamente como no comprovante.</p>
                  {hasHistory && (
                    <label className="flex items-start gap-2 text-xs leading-relaxed text-warn sm:col-span-2">
                      <input id="payment-confirm-history" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
                      <span>Confirmo que revisei o histórico de pagamentos anteriores ({storedPayments.length}) e que este é um novo pagamento.</span>
                    </label>
                  )}
                  {pendingSafe && (
                    <label className="flex items-start gap-2 text-xs leading-relaxed text-warn sm:col-span-2">
                      <input id="payment-confirm-pending" type="checkbox" checked={pendingConfirmed} onChange={event => setPendingConfirmed(event.target.checked)} />
                      <span>Confirmo que revisei o pagamento legado pendente e autorizo o registro dele junto com este pagamento.</span>
                    </label>
                  )}
                  <button data-support-target="closing-register-payment" className="btn btn-primary text-xs sm:col-span-2 sm:justify-self-start" type="submit" disabled={busy || Boolean(gate) || Boolean(operationLocked)}>{busy ? 'Registrando…' : 'Registrar pagamento'}</button>
                </form>
      )}
      {error && <p className="mt-2 inline-message inline-message--danger" role="alert">{error}</p>}
    </section>
  );
}
