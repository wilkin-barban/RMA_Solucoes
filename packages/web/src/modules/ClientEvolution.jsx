import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { brl, dateBR, monthLabel } from '../format.js';
import { closingComposition, evolutionBars, monthContractBreakdown, summarizeClientHistory } from './clientTotals.js';
import { VisitCalculation } from './VisitCalculation.jsx';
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
 *
 * Detalhe enriquecido (01/01/2027, pedido de Wilkin após ver o Modelo B em produção:
 * «demasiado escueto»): each contract in the detail also shows the composition of its
 * fechamento — fee, visits by kind, parts — read from the same month summary Fechamento
 * prints (api.summary, the frozen snapshot of a closed month), the fatura and payment
 * lines the history row carries, and the month's visits one tap further through the
 * shared VisitCalculation. Still read-only: nothing here moves money or state.
 */
export default function ClientEvolution({ clientId, clientName, dataRevision, contracts }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [summaries, setSummaries] = useState({});
  const [openVisits, setOpenVisits] = useState({});
  const summaryToken = useRef(0);
  const summaryRequests = useRef(new Set());
  useEffect(() => {
    let alive = true;
    setRows(null); setFailed(false); setSelectedMonth(null);
    summaryToken.current += 1; summaryRequests.current = new Set(); setSummaries({}); setOpenVisits({});
    if (!clientId) return () => { alive = false; };
    api.history({ clientId })
      .then(result => { if (alive) setRows(result); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [clientId, dataRevision, attempt]);
  // The composition of the open month rides on the month summary of each of its
  // contracts — the same read Fechamento makes (api.summary) — fetched lazily,
  // once per contract and month, and kept for the life of the panel. A read a
  // scope change or a refresh superseded is dropped by the token.
  useEffect(() => {
    if (!rows || !selectedMonth) return;
    const summary = summarizeClientHistory(rows);
    if (!summary.months.some(bucket => bucket.month === selectedMonth)) return;
    const token = summaryToken.current;
    for (const entry of monthContractBreakdown(summary, selectedMonth)) {
      const key = `${entry.contractId}|${selectedMonth}`;
      if (summaryRequests.current.has(key)) continue;
      summaryRequests.current.add(key);
      setSummaries(current => ({ ...current, [key]: { state: 'loading', summary: null } }));
      api.summary(entry.contractId, selectedMonth)
        .then(result => { if (summaryToken.current === token) setSummaries(current => ({ ...current, [key]: { state: 'ready', summary: result } })); })
        .catch(() => { if (summaryToken.current === token) setSummaries(current => ({ ...current, [key]: { state: 'failed', summary: null } })); });
    }
  }, [rows, selectedMonth]);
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
          <ul className="space-y-3 text-sm">
            {detail.map(entry => (
              <ContractComposition
                key={entry.contractId}
                entry={entry}
                label={contractLabel(contractOf(entry.contractId)) || 'Contrato removido'}
                row={(detailBucket.rows ?? []).find(item => item.contractId === entry.contractId) ?? null}
                slot={summaries[`${entry.contractId}|${detailBucket.month}`]}
                visitsOpen={Boolean(openVisits[entry.contractId])}
                onToggleVisits={() => setOpenVisits(current => ({ ...current, [entry.contractId]: !current[entry.contractId] }))}
              />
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

const countLabel = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/**
 * One contract inside the «Detalhe»: its name, total and state, then — once the
 * month summary Fechamento also reads has arrived — the composition of its
 * fechamento (the fee line when the modality has one, the visits counted by
 * kind with their money, the parts), the fatura and payment lines the history
 * row carries (the fatura keeps its own value: when it differs from the
 * closing total, both figures stay on screen), and the month's visits one tap
 * further, rendered by the shared VisitCalculation with the parts crossed by
 * entry, exactly as Fechamento's «Visitas do mês». Read-only throughout.
 */
function ContractComposition({ entry, label, row, slot, visitsOpen, onToggleVisits }) {
  const composition = slot?.state === 'ready' ? closingComposition(slot.summary) : null;
  const visits = slot?.state === 'ready' ? (slot.summary?.breakdown?.visits ?? []) : [];
  const partsByEntry = new Map();
  if (slot?.state === 'ready') {
    for (const part of slot.summary?.parts ?? []) {
      if (!part?.entryId) continue;
      const list = partsByEntry.get(part.entryId) ?? [];
      list.push(part);
      partsByEntry.set(part.entryId, list);
    }
  }
  const counts = composition ? [
    composition.visits.charged > 0 ? countLabel(composition.visits.charged, 'cobrada', 'cobradas') : null,
    composition.visits.included > 0 ? countLabel(composition.visits.included, 'incluída', 'incluídas') : null,
    composition.visits.courtesy > 0 ? countLabel(composition.visits.courtesy, 'cortesia', 'cortesia') : null,
    composition.visits.absence > 0 ? countLabel(composition.visits.absence, 'ausência', 'ausências') : null
  ].filter(Boolean) : [];
  const agrees = composition ? composition.reconciles && composition.totalCents === entry.totalCents : true;
  const paid = entry.states.includes('PAID');
  return (
    <li className="border-t border-line pt-2 first:border-t-0 first:pt-0">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span>{label}</span>
        <span className="tabular text-xs text-muted">{brl(entry.totalCents)} · {entry.states.map(state => closingStateLabels[state] ?? state).join(' · ')}</span>
      </p>
      {slot?.state === 'loading' && <p className="mt-1 text-xs text-muted">Carregando composição…</p>}
      {slot?.state === 'failed' && <p className="mt-1 text-xs text-muted">Não foi possível carregar a composição deste contrato.</p>}
      {composition && (
        <ul className="mt-1 space-y-0.5 text-xs text-soft">
          {composition.feeKind && (
            <li className="flex flex-wrap items-baseline justify-between gap-2">
              <span>{composition.feeKind === 'fixed' ? 'Mensalidade do contrato' : `Abono mensal · cota de ${composition.includedVisits} visita(s), ${composition.includedUsed} utilizada(s)`}</span>
              <span className="tabular">{brl(composition.feeCents)}</span>
            </li>
          )}
          <li className="flex flex-wrap items-baseline justify-between gap-2">
            <span>Visitas{counts.length ? ` (${counts.join(' · ')})` : ''}</span>
            <span className="tabular">{brl(composition.visitsCents)}</span>
          </li>
          <li className="flex flex-wrap items-baseline justify-between gap-2">
            <span>Peças ({composition.partsCount})</span>
            <span className="tabular">{brl(composition.partsTotalCents)}</span>
          </li>
          <li className="flex flex-wrap items-baseline justify-between gap-2">
            <span>Total do fechamento</span>
            <strong className="tabular text-text">{brl(entry.totalCents)}</strong>
          </li>
        </ul>
      )}
      {composition && !agrees && <p className="mt-1 text-xs text-muted" role="status">A composição difere do total do fechamento; confira em Fechamento.</p>}
      {row?.invoiceNumber && (
        <ul className="mt-1 space-y-0.5 text-xs text-muted">
          <li className="flex flex-wrap items-baseline justify-between gap-2">
            <span>Fatura {row.invoiceNumber}{paid ? '' : ' · aguardando pagamento'}</span>
            <span className="tabular">{brl(row.invoiceTotalCents)}</span>
          </li>
          {paid && row.paidAt && (
            <li className="flex flex-wrap items-baseline justify-between gap-2">
              <span>Pagamento em {dateBR(row.paidAt)}</span>
              {row.paidAmountCents != null && <span className="tabular">{brl(row.paidAmountCents)}</span>}
            </li>
          )}
        </ul>
      )}
      {composition && visits.length > 0 && (
        <>
          <button type="button" data-support-target="overview-evolution-visits" aria-expanded={visitsOpen} onClick={onToggleVisits} className="btn mt-2 text-xs">
            {visitsOpen ? 'Ocultar visitas do mês' : 'Ver as visitas do mês'}
          </button>
          {visitsOpen && (
            <ul className="mt-2 space-y-2">
              {visits.map(visit => (
                <li key={visit.id}><VisitCalculation visit={visit} modality={composition.modality} parts={partsByEntry.get(visit.id) ?? []} /></li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}
