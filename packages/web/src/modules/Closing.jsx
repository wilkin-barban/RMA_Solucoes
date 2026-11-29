import { useEffect, useState } from 'react';
import { api, parameterError } from '../api.js';
import { BillingBreakdown } from './Overview.jsx';
import { brl, hours, whatsappSummary } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const next = { DRAFT: 'SENT', SENT: 'BILLED', BILLED: 'PAID' };

export default function Closing({ shared }) {
  const { contractId, month, clients, contracts } = shared;
  const [closing, setClosing] = useState(null);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');

  const load = async () => {
    setError('');
    try {
      const list = await api.closings(contractId);
      const current = list.find(item => item.month === month) ?? null;
      setClosing(current);
      setSummary(await api.summary(contractId, month));
    } catch (problem) { setError(parameterError(problem)); }
  };
  useEffect(() => { if (contractId) load(); }, [contractId, month]);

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
        <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="panel p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{clientName} · {month}</h2>
              <span className={`status status-${closing?.state ?? summary.state}`}>{closing?.state ?? summary.state}</span>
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
              {closing && next[closing.state] && <button className="btn btn-primary" type="button" onClick={advance} disabled={busy}>Avançar para {next[closing.state]}</button>}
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
    </section>
  );
}

function History({ id }) {
  const [detail, setDetail] = useState(null);
  useEffect(() => { let alive = true; api.closing(id).then(data => { if (alive) setDetail(data); }).catch(() => {}); return () => { alive = false; }; }, [id]);
  if (!detail) return <Loading label="Carregando histórico…" />;
  return (
    <ol className="space-y-2 text-xs">
      {detail.events.map((event, index) => (
        <li key={`${event.createdAt}-${index}`} className="flex items-start justify-between gap-3 border-b border-[#1D3A47] pb-2">
          <span><span className="font-semibold">{event.action}</span>{event.toState ? ` → ${event.toState}` : ''}{event.reason ? <span className="block text-[#9FB3BF]">{event.reason}</span> : null}</span>
          <time className="tabular whitespace-nowrap text-[#9FB3BF]" dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('pt-BR')}</time>
        </li>
      ))}
    </ol>
  );
}
