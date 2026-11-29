import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { brl, hours, monthLabel, share } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const metrics = [['Normal', 'normalMinutes'], ['Extra', 'extraMinutes'], ['Especial', 'specialMinutes']];

export default function Overview({ shared }) {
  const { contractId, month, contracts } = shared;
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();

  useEffect(() => {
    if (!contractId) return;
    let alive = true;
    setSummary(null); setError('');
    api.summary(contractId, month).then(data => { if (alive) setSummary(data); }).catch(problem => { if (alive) setError(problem.message); });
    return () => { alive = false; };
  }, [contractId, month]);

  return (
    <section aria-labelledby="overview-title">
      <div className="module-head">
        <h1 id="overview-title">Visão geral</h1>
        <div className="flex items-center gap-3">
          <span>{monthLabel(month)}</span>
          <HelpButton moduleId="overview" />
        </div>
      </div>
      <Scope shared={shared} />
      {contracts.length === 0 && (
        <p className="rounded-lg border border-dashed border-[#2B4B59] px-4 py-8 text-center text-sm text-[#9FB3BF]">
          Nenhum contrato cadastrado. Cadastre um cliente e um contrato em Parâmetros para começar os lançamentos.
        </p>
      )}
      {!summary && !error && contractId && <Loading />}
      {summary && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metrics.map(([label, key]) => (
              <article key={key} className="kpi">
                <h2 className="text-xs text-[#9FB3BF]">{label}</h2>
                <p className="tabular mt-1 text-xl font-semibold">{hours(summary.totals[key])}</p>
                <p className="tabular text-[11px] text-[#9FB3BF]">{share(summary.totals[key], summary.totals.totalMinutes)}% das horas</p>
              </article>
            ))}
            <article className="kpi border-[#3E5B2A] bg-[#162B22]">
              <h2 className="text-xs text-[#9FB3BF]">Total</h2>
              <p className="tabular mt-1 text-xl font-semibold text-[#8ED9B6]">{brl(summary.totals.amountCents)}</p>
              <p className="tabular text-[11px] text-[#9FB3BF]">{hours(summary.totals.totalMinutes)} · {monthLabel(month)}</p>
            </article>
          </div>
          <div className="panel mb-4 p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-[#9FB3BF]"><span>Participação por categoria</span><span className="tabular">{summary.clientName}</span></div>
            <div className="flex h-3 overflow-hidden rounded-full bg-[#0F2632]" role="img" aria-label={`Normal ${share(summary.totals.normalMinutes, summary.totals.totalMinutes)}%, extra ${share(summary.totals.extraMinutes, summary.totals.totalMinutes)}%, especial ${share(summary.totals.specialMinutes, summary.totals.totalMinutes)}%`}>
              <span className="bg-[#4C8FB0]" style={{ width: `${share(summary.totals.normalMinutes, summary.totals.totalMinutes)}%` }} />
              <span className="bg-[#E86F1A]" style={{ width: `${share(summary.totals.extraMinutes, summary.totals.totalMinutes)}%` }} />
              <span className="bg-[#8ED9B6]" style={{ width: `${share(summary.totals.specialMinutes, summary.totals.totalMinutes)}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div><dt className="text-[#9FB3BF]">Lançamentos</dt><dd className="tabular">{summary.entries.length}</dd></div>
              <div><dt className="text-[#9FB3BF]">Cobrados</dt><dd className="tabular">{summary.entries.filter(entry => entry.attendance === 'BILLED').length}</dd></div>
              <div><dt className="text-[#9FB3BF]">Sem cobrança</dt><dd className="tabular">{summary.entries.filter(entry => entry.attendance === 'UNBILLED_SERVICE').length}</dd></div>
              <div><dt className="text-[#9FB3BF]">Situação</dt><dd><span className={`status status-${summary.state}`}>{summary.state}</span></dd></div>
            </dl>
          </div>
        </>
      )}
    </section>
  );
}
