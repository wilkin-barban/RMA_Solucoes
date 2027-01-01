import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { brl, monthLabel } from '../format.js';
import { evolutionBars, monthContractBreakdown, summarizeClientHistory } from './clientTotals.js';
import { contractLabel } from './parameters/contractLabel.js';

const closingStateLabels = { SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' };

/**
 * «Evolução do cliente» (Visão geral, 30/12/2026): the selected client's fechamentos as one
 * stacked bar per month — Pago in green, Pendente in the accent — over the accumulated line.
 * It aggregates the same `api.history` rows, through the same summarizeClientHistory, as the
 * «Acumulado do cliente» panel in Parâmetros, so the two views read the same cents. A client
 * with no fechamento yet shows no card. Read-only: money moves in Fechamento, not here.
 *
 * Modelo B (01/01/2027): every bar prints its month total in full, the strip under the chart
 * sums the whole period as «Total do período», the counting rule is written beside the
 * chart, and tapping a month opens its per-contract detail underneath — the month's rows
 * grouped by contract through monthContractBreakdown, so the detail rebuilds the total
 * over the bar to the cent. Tapping the open month again closes the detail. The history
 * the chart reads never carries drafts, so every line here is an enviado, faturado or
 * pago fechamento.
 */
export default function ClientEvolution({ clientId, clientName, dataRevision, contracts }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState(null);
  useEffect(() => {
    let alive = true;
    setRows(null); setFailed(false); setSelectedMonth(null);
    if (!clientId) return () => { alive = false; };
    api.history({ clientId })
      .then(result => { if (alive) setRows(result); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [clientId, dataRevision, attempt]);
  if (!clientId) return null;
  if (failed) return (
    <div className="panel mb-4 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-text">Evolução do cliente</h2>
        <span className="text-xs text-muted">{clientName} · todos os contratos</span>
      </div>
      <p className="inline-message inline-message--danger" role="alert">Não foi possível carregar a evolução do cliente. <button data-support-target="global-retry" type="button" className="btn" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></p>
    </div>
  );
  if (!rows) return <div className="panel mb-4 p-4 text-sm text-muted" role="status">Carregando evolução…</div>;
  if (!rows.length) return null;
  const summary = summarizeClientHistory(rows);
  const bars = evolutionBars(summary);
  const reading = bars.map(bar => `${monthLabel(bar.month)}: ${brl(bar.totalCents)} (${bar.pendingCents > 0 ? `${brl(bar.paidCents)} pago, ${brl(bar.pendingCents)} pendente` : 'pago'})`).join('; ');
  const contractOf = id => (contracts ?? []).find(contract => contract.id === id);
  const detailBucket = summary.months.find(bucket => bucket.month === selectedMonth) ?? null;
  const detail = detailBucket ? monthContractBreakdown(summary, detailBucket.month) : [];
  return (
    <div className="panel mb-4 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-text">Evolução do cliente</h2>
        <span className="text-xs text-muted">{clientName} · todos os contratos</span>
      </div>
      <div className="overflow-x-auto">
        <div
          className="flex h-[170px] items-end gap-6 border-b border-line px-2"
          style={{ minWidth: `${bars.length * 5}rem` }}
          role="group"
          aria-label={`Evolução mensal de ${clientName}: ${reading}`}
        >
          {bars.map(bar => (
            <button
              key={bar.month}
              type="button"
              data-support-target="overview-evolution-month"
              aria-pressed={detailBucket?.month === bar.month}
              onClick={() => setSelectedMonth(current => (current === bar.month ? null : bar.month))}
              className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-md px-0.5 ${detailBucket?.month === bar.month ? 'bg-field' : ''}`}
            >
              <span className="tabular mb-1.5 whitespace-nowrap text-xs">{brl(bar.totalCents)}</span>
              <div className="flex w-full max-w-[52px] flex-col-reverse overflow-hidden rounded-t-md" style={{ height: `${bar.heightPx}px` }}>
                {bar.paidCents > 0 && <span className="block w-full bg-paid" style={{ flexGrow: bar.paidCents }} />}
                {bar.pendingCents > 0 && <span className="block w-full bg-accent" style={{ flexGrow: bar.pendingCents }} />}
              </div>
              <span className={`tabular mt-2 text-xs ${detailBucket?.month === bar.month ? 'font-semibold text-text' : 'text-muted'}`}>{monthLabel(bar.month)}</span>
            </button>
          ))}
        </div>
      </div>
      {detailBucket && (
        <div className="mt-3 rounded-lg border border-line p-3">
          <p className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold text-text">Detalhe de {monthLabel(detailBucket.month)}</span>
            <span className="tabular text-xs text-muted">Total do mês <strong className="text-sm text-text">{brl(detailBucket.totalCents)}</strong></span>
          </p>
          <ul className="space-y-1 text-sm">
            {detail.map(entry => (
              <li key={entry.contractId} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>{contractLabel(contractOf(entry.contractId)) || 'Contrato removido'}</span>
                <span className="tabular text-xs text-muted">{brl(entry.totalCents)} · {entry.states.map(state => closingStateLabels[state] ?? state).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex gap-6 text-xs text-muted">
        <span><span className="mr-1.5 inline-block h-[9px] w-[9px] rounded-[3px] bg-paid" />Pago</span>
        <span><span className="mr-1.5 inline-block h-[9px] w-[9px] rounded-[3px] bg-accent" />Pendente</span>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-soft">
        <span>Total do período <strong className="tabular text-text">{brl(summary.totalCents)}</strong></span>
        <span>Pago <strong className="tabular text-text">{brl(summary.paidCents)}</strong></span>
        <span>Pendente <strong className="tabular text-text">{brl(summary.pendingCents)}</strong></span>
      </p>
      <p className="mt-2 text-xs text-muted">Soma dos fechamentos enviados, faturados e pagos de todos os contratos do cliente. Rascunhos não entram na conta.</p>
    </div>
  );
}
