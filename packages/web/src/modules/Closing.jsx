import { useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import { BillingBreakdown } from './Overview.jsx';
import { brl, hours, whatsappSummary } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import InvoiceForm from '../components/InvoiceForm.jsx';

const next = { DRAFT: 'SENT', SENT: 'BILLED', BILLED: 'PAID' };
const stateLabels = { DRAFT: 'Rascunho', SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' };
const advanceLabels = { DRAFT: 'Enviar para conferência', SENT: 'Marcar como faturado', BILLED: 'Marcar como pago' };

export default function Closing({ shared }) {
  const { contractId, month, clients, contracts } = shared;
  const [closing, setClosing] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const loadToken = useRef(0);
  const closingRef = useRef(null);
  const dialog = useDialog();

  useEffect(() => { closingRef.current = closing; }, [closing]);

  const load = async () => {
    const token = ++loadToken.current;
    setError(''); setClosing(null); setSummary(null);
    try {
      const list = await api.closings(contractId);
      if (token !== loadToken.current) return;
      const current = list.find(item => item.month === month) ?? null;
      setClosing(current);
      const nextSummary = await api.summary(contractId, month);
      if (token === loadToken.current) setSummary(nextSummary);
    } catch (problem) { if (token === loadToken.current) setError(parameterError(problem)); }
  };
  useEffect(() => {
    if (!contractId) { loadToken.current += 1; setClosing(null); setSummary(null); setError(''); return; }
    load();
    return () => { loadToken.current += 1; };
  }, [contractId, month]);

  async function create() {
    setBusy(true);
    try { const created = await api.createClosing({ contractId, month }); setClosing(created); await load(); } catch (problem) { setError(parameterError(problem)); } finally { setBusy(false); }
  }
  async function advance() {
    setBusy(true);
    try { await api.transition(closing.id, next[closing.state]); await load(); } catch (problem) { setError(parameterError(problem)); } finally { setBusy(false); }
  }
  async function reopen(event) {
    event.preventDefault();
    setBusy(true);
    try { await api.reopen(closing.id, reason); setReason(''); await load(); } catch (problem) { setError(parameterError(problem)); } finally { setBusy(false); }
  }
  async function openPdf() {
    try {
      const response = await api.closingPdf(closing.id);
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw { payload, message: payload?.detail ?? payload?.message ?? 'Falha ao gerar PDF' };
      }
      window.open(URL.createObjectURL(await response.blob()), '_blank', 'noopener');
    } catch (problem) { setError(problem?.payload?.detail ?? parameterError(problem)); }
  }

  const clientName = clients.find(client => client.id === contracts.find(contract => contract.id === contractId)?.clientId)?.name ?? '';
  const invoiceSaved = (registeredClosing, saved) => {
    // The form reports the closing snapshot it was opened for. A scope change, reopen or
    // reload replaces that object, so a late response is dropped even when the id is the same.
    if (!closingRef.current || closingRef.current !== registeredClosing) return;
    setClosing(current => (current === registeredClosing ? { ...current, ...saved } : current));
    dialog?.notify('Fatura externa registrada.', 'Concluído');
  };
  const message = summary ? whatsappSummary({ clientName, month, totals: summary.totals }) : '';
  return (
    <section aria-labelledby="closing-title">
      <div className="module-head">
        <h1 id="closing-title">Fechamento</h1>
        <div className="flex items-center gap-3">
          <span>{month}</span>
          <HelpButton moduleId="closing" />
        </div>
      </div>
      <Scope shared={shared} />
      {!summary && !error && <Loading />}
      {summary && (
        <div className="grid items-start gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="panel p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{clientName} · {month}</h2>
              <span className={`status status-${closing?.state ?? summary.state}`} title={`Situação ${closing?.state ?? summary.state}`}>{stateLabels[closing?.state ?? summary.state] ?? (closing?.state ?? summary.state)}</span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-[#9FB3BF]">Normal</dt><dd className="tabular">{hours(summary.totals.normalMinutes)}</dd></div>
              <div><dt className="text-xs text-[#9FB3BF]">Extra</dt><dd className="tabular">{hours(summary.totals.extraMinutes)}</dd></div>
              <div><dt className="text-xs text-[#9FB3BF]">Especial</dt><dd className="tabular">{hours(summary.totals.specialMinutes)}</dd></div>
              <div><dt className="text-xs text-[#9FB3BF]">Total</dt><dd className="tabular font-semibold text-[#8ED9B6]">{brl(summary.totals.amountCents)}</dd></div>
            </dl>
            <BillingBreakdown breakdown={summary.breakdown} total={summary.totals.amountCents} embedded />
            <div className="mt-4 flex flex-wrap gap-2">
              {!closing && <button className="btn btn-primary" type="button" onClick={create} disabled={busy}>Criar rascunho</button>}
              {closing && next[closing.state] && <button className="btn btn-primary" type="button" onClick={advance} disabled={busy}>{advanceLabels[closing.state] ?? `Avançar para ${stateLabels[next[closing.state]] ?? next[closing.state]}`}</button>}
              {closing && <button className="btn" type="button" onClick={openPdf}>Abrir PDF A4</button>}
              {message && <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Resumo para WhatsApp</a>}
            </div>
            {closing && closing.state !== 'DRAFT' && (
              <form onSubmit={reopen} className="mt-4 flex flex-wrap items-end gap-2 border-t border-[#274755] pt-3">
                <label className="flex-1 text-xs text-[#9FB3BF]">Reabrir com motivo registrado<input className="field mt-1" required minLength={1} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
                <button className="btn" type="submit" disabled={busy}>Reabrir</button>
              </form>
            )}
          </div>
          <div className="panel p-4">
            <h2 className="mb-2 text-sm font-semibold">Histórico do fechamento</h2>
            {!closing && <Empty>Ainda não há fechamento para este mês.</Empty>}
            {closing && <History id={closing.id} />}
          </div>
        </div>
      )}
      {closing && (
        <div className="panel mt-4 p-4">
          <InvoiceForm
            key={`invoice-${closing.id}-${closing.invoiceNumber ?? 'none'}-${closing.invoiceTotalCents ?? 'none'}`}
            closing={closing}
            onSaved={invoiceSaved}
          />
        </div>
      )}
    </section>
  );
}

function History({ id }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const token = useRef(0);
  const load = () => {
    const current = ++token.current;
    setError(''); setDetail(null);
    api.closing(id).then(data => { if (current === token.current) setDetail(data); }).catch(problem => { if (current === token.current) setError(parameterError(problem)); });
  };
  useEffect(() => { load(); return () => { token.current += 1; }; }, [id]);
  if (error) return <div><p className="text-sm text-[#FCA5A5]" role="alert">{error}</p><button className="btn mt-3 text-xs" type="button" onClick={load}>Tentar novamente</button></div>;
  if (!detail) return <Loading label="Carregando histórico…" />;
  return (
    <ol className="space-y-2 text-xs">
      {detail.events.map((event, index) => (
        <li key={`${event.createdAt}-${index}`} className="history-event">
          <span className="history-dot" aria-hidden="true" />
          <span className="history-copy"><span className="font-semibold">{event.action === 'CREATE' ? 'Rascunho criado' : event.action === 'REOPEN' ? 'Fechamento reaberto' : 'Mudança de situação'}</span>{event.toState ? <span className="history-transition">{event.fromState ? `${stateLabels[event.fromState] ?? event.fromState} → ` : ''}{stateLabels[event.toState] ?? event.toState}</span> : null}{event.reason ? <span className="block text-[#9FB3BF]">{event.reason}</span> : null}</span>
          <time className="tabular whitespace-nowrap text-[#9FB3BF]" dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('pt-BR')}</time>
        </li>
      ))}
    </ol>
  );
}
