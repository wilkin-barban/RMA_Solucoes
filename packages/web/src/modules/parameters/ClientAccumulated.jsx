import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { brl, monthLabel } from '../../format.js';
import { summarizeClientHistory } from '../clientTotals.js';
import { contractLabel } from './contractLabel.js';

/**
 * «Acumulado do cliente» (Santa Clara review, Fase 3, 29/12/2026): the client's whole history
 * at a glance — total, paid and pending over every contract, a bar per month and the same
 * reading per contract — aggregated in the browser from the rows `api.history` already
 * returns for the client. Read-only: a bar opens its month in Fechamento, where money moves.
 * A client without any fechamento yet shows no panel at all.
 */
export default function ClientAccumulated({ clientId, contracts, onOpenMonth }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setRows(null); setFailed(false);
    if (!clientId) return () => { alive = false; };
    api.history({ clientId })
      .then(result => { if (alive) setRows(result); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [clientId, attempt]);
  if (!clientId) return null;
  if (failed) return (
    <div className="panel mb-4 p-4">
      <h2 className="mb-3 text-sm font-semibold text-text">Acumulado do cliente</h2>
      <p className="inline-message inline-message--danger" role="alert">Não foi possível carregar o acumulado do cliente. <button data-support-target="global-retry" type="button" className="btn" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></p>
    </div>
  );
  if (!rows) return <div className="panel mb-4 p-4 text-sm text-muted" role="status">Carregando acumulado…</div>;
  if (!rows.length) return null;
  const summary = summarizeClientHistory(rows);
  const maxMonth = Math.max(...summary.months.map(item => item.totalCents), 1);
  const contractOf = id => (contracts ?? []).find(contract => contract.id === id);
  const openMonth = bucket => {
    const target = bucket.rows.find(row => row.paymentStatus !== 'paid') ?? bucket.rows[0];
    onOpenMonth(clientId, target.contractId, bucket.month);
  };
  return (
    <div className="panel mb-4 p-4">
      <h2 className="mb-3 text-sm font-semibold text-text">Acumulado do cliente</h2>
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="kpi">
          <h3 className="text-xs text-muted">Total fechado</h3>
          <p className="tabular mt-1 text-lg font-semibold">{brl(summary.totalCents)}</p>
        </div>
        <div className="kpi border-success-line bg-success-bg">
          <h3 className="text-xs text-muted">Pago</h3>
          <p className="tabular mt-1 text-lg font-semibold text-success">{brl(summary.paidCents)}</p>
        </div>
        <div className="kpi">
          <h3 className="text-xs text-muted">Pendente</h3>
          <p className={`tabular mt-1 text-lg font-semibold ${summary.pendingCents > 0 ? 'text-warn' : ''}`}>{brl(summary.pendingCents)}</p>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">
        {(contracts ?? []).length} {(contracts ?? []).length === 1 ? 'contrato' : 'contratos'} · {summary.closings} {summary.closings === 1 ? 'fechamento' : 'fechamentos'} · {summary.parts} {summary.parts === 1 ? 'peça' : 'peças'}
      </p>
      <div className="mb-3 space-y-1.5">
        {summary.months.map(bucket => (
          <button
            key={bucket.month}
            type="button"
            data-support-target="parameters-accumulated-month"
            className="flex w-full items-center gap-2 text-left"
            onClick={() => openMonth(bucket)}
            aria-label={`Abrir fechamento de ${monthLabel(bucket.month)}`}
          >
            <span className="tabular w-16 shrink-0 text-xs text-muted">{monthLabel(bucket.month)}</span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-field">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.max(2, Math.round((bucket.totalCents / maxMonth) * 100))}%`, background: bucket.pendingCents > 0 ? 'var(--color-warn)' : 'var(--color-success)' }}
              />
            </span>
            <span className="tabular w-24 shrink-0 text-right text-xs">{brl(bucket.totalCents)}</span>
          </button>
        ))}
      </div>
      <ul className="space-y-1 text-sm">
        {summary.contracts.map(bucket => (
          <li key={bucket.contractId} className="flex flex-wrap items-baseline justify-between gap-2">
            <span>{contractLabel(contractOf(bucket.contractId)) || 'Contrato removido'}</span>
            <span className="tabular text-xs text-muted">
              {brl(bucket.totalCents)}{bucket.pendingCents > 0 ? ` · pendente ${brl(bucket.pendingCents)}` : ' · pago'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
