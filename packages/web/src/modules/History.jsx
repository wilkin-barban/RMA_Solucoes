import { useEffect, useState } from 'react';
import { api, formatCnpj } from '../api.js';
import { brl, hours, monthLabel } from '../format.js';
import { HelpButton } from '../components/HelpDialog.jsx';
import { contractLabel, contractTypeLabel } from './parameters/contractLabel.js';
import { sortByCompetenceDesc } from './historyOrder.js';
import { summarizeClientHistory } from './clientTotals.js';
import { downloadPdf } from '../pdfWindow.js';
import { SaveFeedback, Spinner, useSaveAction } from '../components/SaveFeedback.jsx';

const blank = { client: '', clientId: '', clientLabel: '', contractId: '', year: '', month: '', contractType: '', paymentStatus: '' };
const types = { VARIABLE: 'Variável', FIXED_MONTHLY: 'Mensal fixo' };
const date = value => value ? value.slice(0, 10).split('-').reverse().join('/') : '—';
const money = value => value == null ? '—' : brl(value);
const cnpj = value => formatCnpj(value) || '—';

export default function History({ shared }) {
  const [filters, setFilters] = useState(blank);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const pdfSave = useSaveAction();
  const [attempt, setAttempt] = useState(0);
  const update = (key, value) => setFilters(current => ({ ...current, [key]: value, ...(key === 'client' ? { clientId: '', clientLabel: '' } : {}) }));
  const clientName = id => shared.clients?.find(client => client.id === id)?.name ?? '';
  const contracts = (shared.contracts ?? []).filter(contract => !filters.clientId || contract.clientId === filters.clientId);
  useEffect(() => {
    let alive = true;
    setRows(null); setError(false);
    if (filters.year && !/^[1-9]\d{3}$/.test(filters.year)) return () => { alive = false; };
    // clientLabel is UI-only: it documents the hidden client filter and must never reach the API.
    const { clientLabel, ...query } = filters;
    api.history({ ...query, client: filters.client.trim() }).then(result => { if (alive) setRows(sortByCompetenceDesc(result)); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [filters, attempt]);
  async function download(row) {
    // B6 (auditoria 2026-12): a real button, never an anchor. The href it used
    // to carry answered 401 without the Authorization header, so a Ctrl+click
    // or a middle click landed on the raw refusal; the click handler was the
    // only path that worked. Validated like every other closing PDF, revoked
    // late, with the same single feedback panel and synchronous lock.
    await pdfSave.run(async () => {
      await downloadPdf({ request: () => api.closingPdf(row.closingId), filename: `fechamento-${row.month}.pdf` });
      return `PDF baixado: fechamento-${row.month}.pdf.`;
    }, () => 'Não foi possível baixar o PDF. Tente novamente.');
  }
  return <section aria-labelledby="history-title">
    <div className="module-head"><h1 id="history-title">Histórico</h1><HelpButton moduleId="history" /></div>
    <p className="mb-4 text-sm leading-relaxed text-soft">O Histórico mostra apenas meses enviados, faturados ou pagos. Um mês em rascunho ainda não aparece aqui: consulte e avance o rascunho no módulo Fechamento.</p>
    <div data-support-target="history-filters" className="panel mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(200px,1.4fr)_7rem_minmax(180px,1.2fr)_7rem_minmax(160px,1fr)_10rem_auto]">
      <label className="text-xs text-muted">Cliente ou CNPJ<input className="field mt-1" value={filters.client} onChange={e => update('client', e.target.value)} /></label>
      <label className="text-xs text-muted">Ano<input className="field mt-1" inputMode="numeric" maxLength={4} value={filters.year} onChange={e => update('year', e.target.value)} /></label>
      <label className="text-xs text-muted">Contrato<select className="field mt-1" value={filters.contractId} onChange={e => update('contractId', e.target.value)}><option value="">Todos</option>{contracts.map(contract => <option key={contract.id} value={contract.id}>{clientName(contract.clientId) || 'Cliente'} · {contractLabel(contract)}</option>)}</select></label>
      <label className="text-xs text-muted">Mês<select className="field mt-1" value={filters.month} onChange={e => update('month', e.target.value)}><option value="">Todos</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>{String(i + 1).padStart(2, '0')}</option>)}</select></label>
      <label className="text-xs text-muted">Tipo de contrato<select className="field mt-1" value={filters.contractType} onChange={e => update('contractType', e.target.value)}><option value="">Todos</option>{Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="text-xs text-muted">Pagamento<select className="field mt-1" value={filters.paymentStatus} onChange={e => update('paymentStatus', e.target.value)}><option value="">Todos</option><option value="pending">Pendente</option><option value="paid">Pago</option></select></label>
      <button data-support-target="history-clear" type="button" className="btn history-clear" onClick={() => setFilters(blank)}>Limpar filtros</button>
    </div>
    {filters.clientId && <p className="mb-3 inline-message inline-message--warn" role="status">Cliente filtrado: <strong>{filters.clientLabel || clientName(filters.clientId) || 'cliente selecionado'}</strong> <button data-support-target="history-client-filter" type="button" className="underline" onClick={() => setFilters(current => ({ ...current, clientId: '', clientLabel: '' }))}>Remover filtro</button></p>}
    {filters.clientId && rows && rows.length > 0 && !filters.client.trim() && !filters.contractId && !filters.year && !filters.month && !filters.contractType && !filters.paymentStatus && (() => {
      // Santa Clara Fase 3: with only the client filter on, the rows on screen are the client's
      // whole archive, so the strip can read as the client's own accumulated totals.
      const accumulated = summarizeClientHistory(rows);
      return <p className="panel mb-3 p-3 text-sm" role="status">Acumulado do cliente: <strong>Total {money(accumulated.totalCents)}</strong> · <strong>Pago {money(accumulated.paidCents)}</strong> · <strong>Pendente {money(accumulated.pendingCents)}</strong></p>;
    })()}
    {filters.year && !/^[1-9]\d{3}$/.test(filters.year) ? <p className="inline-message inline-message--danger" role="alert">Informe um ano com quatro dígitos.</p> : error ? <div className="inline-message inline-message--danger" role="alert"><p>Não foi possível carregar o histórico.</p><button data-support-target="global-retry" className="btn mt-2" type="button" onClick={() => setAttempt(n => n + 1)}>Tentar novamente</button></div> : !rows ? <p className="inline-message inline-message--info" role="status">Carregando histórico…</p> : <>
      <p className="mb-3 text-sm text-muted">{rows.length} {rows.length === 1 ? 'resultado' : 'resultados'}</p>
      <SaveFeedback feedback={pdfSave.feedback} className="mb-3" />
      {!rows.length ? <p className="panel p-4">Nenhum mês fechado para os filtros selecionados.</p> : <div className="space-y-2">{rows.map(row => <article key={row.closingId} className="panel history-card">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{row.clientName} · {monthLabel(row.month)}</h2><span aria-label={row.paymentStatus === 'paid' ? 'Pagamento pago' : 'Pagamento pendente'} className={`status ${row.paymentStatus === 'paid' ? 'status-PAID' : 'status-SENT'}`}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="7" stroke="currentColor" /><path d={row.paymentStatus === 'paid' ? 'M4 8l3 3 5-6' : 'M8 4v5M8 12v1'} stroke="currentColor" strokeWidth="1.5" /></svg>{row.paymentStatus === 'paid' ? 'Pago' : 'Pendente'}</span></div>
        <p className="mt-1 text-xs text-muted">CNPJ: {cnpj(row.clientCnpj)} · {contractTypeLabel(row)}</p>
        <p className="mt-1 text-xs text-muted">Contrato: {contractLabel(contracts.find(contract => contract.id === row.contractId)) || contractTypeLabel(row)}</p>
        <dl className="history-facts mt-3 text-sm"><div><dt>Total calculado</dt><dd>{money(row.calculatedTotalCents)}</dd></div><div><dt>Fatura externa</dt><dd>{row.invoiceNumber || '—'} · {money(row.invoiceTotalCents)}</dd></div><div><dt>Vencimento</dt><dd>{date(row.dueDate)}</dd></div><div><dt>Pago em</dt><dd>{date(row.paidAt)}</dd></div></dl>
        <div className="mt-4 actions-row actions-row-start"><button data-support-target="history-open-month" type="button" className="btn btn-primary" onClick={() => shared.openHistoryClosing(row.clientId, row.contractId, row.month)}>Abrir mês</button>{row.internalPdfAvailable && <button data-support-target="history-pdf" type="button" className="btn" onClick={() => download(row)}>{pdfSave.busy ? <><Spinner />Gerando PDF…</> : 'Baixar PDF interno'}</button>}<a data-support-target="history-whatsapp" className="btn btn-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(`Fechamento ${monthLabel(row.month)} · ${row.clientName}\nTotal ${row.totalMinutes == null ? '—' : hours(row.totalMinutes)} · ${money(row.calculatedTotalCents)}`)}`} target="_blank" rel="noreferrer">Resumo para WhatsApp</a><button data-support-target="history-client" type="button" className="btn" onClick={() => setFilters({ ...blank, clientId: row.clientId, clientLabel: row.clientName })}>Histórico do cliente</button></div>
      </article>)}</div>}
    </>}
  </section>;
}
