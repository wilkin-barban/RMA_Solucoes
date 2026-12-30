import { useEffect, useState } from 'react';
import { api, parameterError } from '../api.js';
import { brl, dateBR, holidayNames, hours, monthLabel, share, visitDays, visitDaysReading } from '../format.js';
import Scope from '../components/Scope.jsx';
import { Loading } from '../components/State.jsx';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import ClientContractWizard from './wizards/ClientContractWizard.jsx';
import EntryWizard from './wizards/EntryWizard.jsx';
import ClosingWizard from './wizards/ClosingWizard.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import { contractTypeLabel } from './parameters/contractLabel.js';
import ClientEvolution from './ClientEvolution.jsx';

const metrics = [['Normal', 'normalMinutes'], ['Extra', 'extraMinutes'], ['Especial', 'specialMinutes']];
const bands = [['Normal', 'normalMinutes', 'normalRateCents'], ['Extra', 'extraMinutes', 'extraRateCents'], ['Especial', 'specialMinutes', 'specialRateCents']];

export function VisitCalculation({ visit, modality, parts = [] }) {
  // The same inclusion reads differently per modality: a retainer uses a quota of included visits,
  // while a fixed contract includes the visit in its monthly fee and calls the rest extra.
  const fixed = modality === 'FIXED_MONTHLY';
  const status = visit.included ? (fixed ? 'visita incluída na mensalidade' : 'visita incluída no abono') : visit.attendance && visit.attendance !== 'BILLED' ? 'sem cobrança' : fixed ? 'visita extra' : 'visita cobrada';
  // An overnight visit is one visit with one total; this second line only shows how that window is
  // distributed over the calendar days it touches, the same division the API already bills.
  const days = visitDays(visit.date, visit.start, visit.end);
  return <div className="visit-calculation">
    <p className="visit-head">{dateBR(visit.date)} · {visit.start ?? '—'}–{visit.end ?? '—'}{visit.workedMinutes ? ` · ${hours(visit.workedMinutes)} registradas` : ''} — {status}</p>
    {days.length > 1 && <p className="visit-days text-muted">Por dia: {visitDaysReading(days, holidayNames(visit.holidays))}</p>}
    {visit.schedule ? <>
      <p className="visit-schedule">Vigência desde {dateBR(visit.schedule.effectiveFrom)} (pela data de início da visita).</p>
      <p className="visit-bands">{bands.map(([label, minutes, rate], index) => <span key={minutes}>{index > 0 && ' · '}{label}: {visit[minutes] ?? 0} min × {brl(visit.schedule[rate])}/hora</span>)}</p>
      {visit.included && <p className="visit-note">Visita incluída: os minutos são informativos, sem cobrança adicional.</p>}
      <p className="visit-value">Valor da visita: <strong className="tabular">{brl(visit.amountCents)}</strong></p>
    </> : <p className="visit-note">{visit.included ? (fixed ? 'Sem tarifa adicional: esta visita está incluída na mensalidade.' : 'Sem tarifa adicional: esta visita está incluída no abono.') : 'Nenhuma vigência aplicada a esta visita.'}</p>}
    {parts.length > 0 && <ul className="visit-parts">{parts.map(part => <li key={part.id ?? `${part.entryId}-${part.name}`}><span>Peça: {part.name}</span><strong className="tabular">{brl(part.costCents)}</strong></li>)}</ul>}
  </div>;
}

export function BillingBreakdown({ breakdown, total, state, hasClosing = true, onOpenEntries, navigationLocked = false, embedded = false, open, onOpenChange }) {
  const retainer = breakdown?.modality === 'RETAINER_WITH_INCLUDED_VISITS';
  const fixed = breakdown?.modality === 'FIXED_MONTHLY';
  const labour = (breakdown?.visits ?? []).reduce((sum, visit) => sum + Number(visit.amountCents ?? 0), 0);
  const partsTotal = Number(breakdown?.partsTotalCents ?? 0);
  const feeTotal = fixed ? Number(breakdown?.fixedFeeCents ?? 0) : retainer ? Number(breakdown?.retainerFeeCents ?? 0) : 0;
  // The lines must reconcile with the total the month shows; when they do not, say so instead of
  // printing a total the reader cannot rebuild.
  const lineTotal = labour + partsTotal + feeTotal;
  // Auditoria final 17/12: a retainer band valued the included visits too
  // (360 min / R$ 1.200,00), which read as the charge instead of abono
  // R$ 800,00 + excedente R$ 400,00. The panel derives the excess value from
  // the visits it already has, exactly like a fixed contract's extras; the
  // stored band is only a fallback when no visit list arrived.
  const excessVisits = (breakdown?.visits ?? []).filter(visit => visit.attendance === 'BILLED' && !visit.included);
  const excessCents = excessVisits.reduce((sum, visit) => sum + Number(visit.amountCents ?? 0), 0);
  const bandAmount = (key, band) => {
    if (!retainer || !(breakdown?.visits?.length)) return band.amountCents;
    const rate = { normal: 'normalRateCents', extra: 'extraRateCents', special: 'specialRateCents' }[key];
    const weighted = excessVisits.reduce((sum, visit) => sum + (visit.schedule ? Number(visit[`${key}Minutes`] ?? 0) * Number(visit.schedule[rate] ?? 0) : 0), 0);
    return Math.floor((weighted + 30) / 60);
  };
  // The month's parts ride in the summary crossed by entry id, the same cross Lançamentos makes:
  // each visit shows the parts changed in it, under its own value, instead of leaving them only in
  // the aggregated «Peças do mês» line below. A part whose visit is not in the list keeps no line.
  const partsByEntry = new Map();
  for (const part of breakdown?.parts ?? []) {
    if (!part?.entryId) continue;
    const list = partsByEntry.get(part.entryId) ?? [];
    list.push(part);
    partsByEntry.set(part.entryId, list);
  }
  const reconciles = lineTotal === Number(total ?? 0);
  // A faixa label means the same word but not the same thing in every modality: a fixed contract
  // sums every minute and values only the extras, a retainer values the included minutes too, and
  // an hourly month has no quota at all. The meaning is printed beside the numbers it explains.
  const bandMeaning = fixed
    ? 'Minutos de todas as visitas com vigência; o valor considera apenas as visitas extras.'
    : retainer
      ? 'Minutos de todas as visitas com vigência; o valor considera apenas as visitas excedentes, porque as incluídas já estão no abono.'
      : breakdown?.modality === 'HOURLY_FROM_FIRST_VISIT'
        ? 'Minutos e valor de todas as visitas com vigência; não há cota de abono.'
        : 'Minutos e valor das visitas com vigência, conforme a modalidade registrada.';
  return <section className={`billing-explainer ${embedded ? 'billing-explainer--embedded' : 'panel my-4'}`} aria-label="Como este total foi calculado">
    {/* Optional ownership: Closing sends no open/onOpenChange, so the element stays unmanaged and the
    browser keeps the reader's choice across the data refreshes Closing sends. A module that owns the
    choice (Overview) passes both, so its disclosure survives the module being unmounted. */}
    <details className="billing-details" {...(open === undefined ? {} : { open, onToggle: event => onOpenChange?.(event.currentTarget.open) })}>
      <summary data-support-target="overview-calculation" className="billing-summary">
        <span className="billing-summary-copy">
          <h2 className="billing-title">Como este total foi calculado</h2>
          {/* R3-H05: the subtitle names the modality this breakdown explains, never another one. */}
          <span className="billing-hint">{breakdown ? `${fixed ? 'Mensal fixo' : retainer ? 'Abono' : breakdown.modality === 'HOURLY_FROM_FIRST_VISIT' ? 'Por hora' : 'Fechamento'}, faixas e cada visita, sem precisar procurar.` : 'Faixas, visitas e peças do mês, sem precisar procurar.'}</span>
        </span>
        <span className="billing-summary-side">
          <span className="billing-summary-total"><span>Total do mês{hasClosing === false ? ' · Sem fechamento · Prévia' : state && ` · ${statuses.find(([code]) => code === state)?.[1] ?? state}`}</span><strong className="tabular">{brl(total)}</strong></span>
          <span className="billing-toggle"><span className="billing-when-closed">Ver detalhamento</span><span className="billing-when-open">Ocultar detalhamento</span><svg className="billing-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
        </span>
      </summary>
      <div className="billing-body">
        {!breakdown ? <p className="billing-note">O detalhamento não está disponível. Atualize os dados ou tente novamente mais tarde.</p> : <>
          <div className="billing-facts">
            <div><span>Modalidade</span><strong>{contractTypeLabel(breakdown)}{retainer ? ' com visitas incluídas' : fixed ? '' : ' desde a primeira visita'}</strong></div>
            {retainer && <div><span>Abono mensal</span><strong className="tabular">{brl(breakdown.retainerFeeCents)}</strong></div>}
            {retainer && <div><span>Visitas incluídas</span><strong className="tabular">{breakdown.includedUsed} de {breakdown.includedVisits}</strong></div>}
            <div><span>{retainer ? 'Visitas excedentes' : 'Horas registradas (brutas)'}</span><strong className="tabular">{retainer ? breakdown.excessVisits : hours(breakdown.workedMinutes ?? 0)}</strong></div>
          </div>
          {breakdown.bands && <div className="billing-section">
            <h3>Horas de faixas (líquidas) do mês</h3>
            <div className="billing-band-grid">
              {[['Normal', 'normal'], ['Extra', 'extra'], ['Especial', 'special']].map(([label, key]) => {
                const band = breakdown.bands[key];
                return band && <div key={key} className="billing-band">
                  <span>{label}</span>
                  <strong className="tabular">{band.minutes} min</strong>
                  <small>{band.mixedRates ? 'tarifas misturadas' : band.rateCents === null ? 'sem tarifa aplicada' : `${brl(band.rateCents)}/hora`}</small>
                  <b className="tabular">{brl(bandAmount(key, band))}</b>
                  <small className="billing-band-meaning">{bandMeaning}</small>
                </div>;
              })}
            </div>
            <p className="billing-note">{fixed
              ? 'No mensal fixo, os minutos de cada faixa somam todas as visitas e o valor considera apenas as visitas extras; as faixas são informativas e o total usa o valor de cada visita.'
              : retainer
                ? 'No abono, os minutos de cada faixa somam todas as visitas e o valor considera apenas as excedentes; as incluídas são pagas pelo abono mensal, não pela faixa. O total usa o valor de cada visita.'
                : breakdown.modality === 'HOURLY_FROM_FIRST_VISIT'
                  ? 'No contrato por hora não há cota de abono: cada faixa soma os minutos e os valores das visitas com vigência, e o total usa o valor de cada visita.'
                  : 'As faixas incluem minutos de visitas incluídas e são informativas; não representam necessariamente a cobrança. O total usa o valor de cada visita.'}</p>
            <p className="billing-note">Horas registradas (brutas) no mês: {hours(breakdown.workedMinutes ?? 0)}, antes de descontar refeições. As horas de faixas (líquidas) descontam refeições. Sem vigência não há classificação por faixa; a duração fica registrada em cada visita.</p>
          </div>}
          <div className="billing-section">
            <h3>Visitas do mês</h3>
            {breakdown.visits?.length ? <ul className="billing-visits">{breakdown.visits.map(visit => <li key={visit.id}><VisitCalculation visit={visit} modality={breakdown.modality} parts={partsByEntry.get(visit.id) ?? []} /></li>)}</ul> : <p className="billing-note">Nenhuma visita no mês.</p>}
          </div>
          <div className="billing-section">
            <h3>Fechamento das linhas</h3>
            <ul className="billing-lines">
              {fixed && <li><span>Mensalidade do contrato</span><strong className="tabular">{brl(feeTotal)}</strong></li>}
              {retainer && <li><span>Abono mensal · cota de {breakdown.includedVisits} visita(s), {breakdown.includedUsed} utilizada(s)</span><strong className="tabular">{brl(feeTotal)}</strong></li>}
              {retainer
                ? <li><span>Visitas excedentes ({excessVisits.length})</span><strong className="tabular">{brl(excessCents)}</strong></li>
                : <li><span>Visitas do mês ({breakdown.visits?.length ?? 0})</span><strong className="tabular">{brl(labour)}</strong></li>}
              {retainer && labour !== excessCents && <li><span>Outras visitas do mês</span><strong className="tabular">{brl(labour - excessCents)}</strong></li>}
              <li><span>Peças do mês</span><strong className="tabular">{brl(partsTotal)}</strong></li>
              <li className="billing-lines-total"><span>Total das linhas</span><strong className="tabular">{brl(lineTotal)}</strong></li>
            </ul>
            <p className="billing-note">O valor de cada visita é arredondado individualmente. As peças entram pelo custo cadastrado em <button data-support-target="overview-parts" type="button" className="underline" onClick={onOpenEntries} disabled={navigationLocked}>Lançamentos › Peças</button>.</p>
            {!reconciles && <p className="billing-note billing-note--warn" role="status">O total das linhas ({brl(lineTotal)}) difere do total do mês ({brl(total)}). Confira as peças e as visitas antes de fechar.</p>}
          </div>
          <p className="billing-total-row"><span>Total do mês</span><strong className="tabular">{brl(total)}</strong></p>
        </>}
      </div>
    </details>
  </section>;
}

export function VisitCounts({ entries, state, hasClosing = true, modality }) {
  {/* Auditoria final 17/12: «Com cobrança 3» com duas visitas a R$ 0,00.
      Cobrança é valor, não o tipo lançado: incluídas no abono ou na
      mensalidade não cobram nada além da quota. */}
  {/* Santa Clara (29/12): num contrato de quota (mensal fixo ou abono), a
      leitura pelo valor faz toda visita coberta valer «R$ 0,00» e o painel
      dizer «Com cobrança 0» num mês cheio de visitas. Aí os conteos leem o
      tratamento: cobertas pela quota × cobrança extra. Por hora, segue a
      leitura pelo valor. */}
  const quota = modality === 'FIXED_MONTHLY' || modality === 'RETAINER_WITH_INCLUDED_VISITS';
  return <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
    <div><dt className="text-muted">Lançamentos</dt><dd className="tabular">{entries.length}</dd></div>
    {quota ? <>
      <div><dt className="text-muted">{modality === 'FIXED_MONTHLY' ? 'Cobertas pela mensalidade' : 'Cobertas pelo abono'}</dt><dd className="tabular">{entries.filter(entry => entry.included).length}</dd></div>
      <div><dt className="text-muted">Com cobrança extra</dt><dd className="tabular">{entries.filter(entry => entry.attendance === 'BILLED' && !entry.included).length}</dd></div>
    </> : <>
      <div><dt className="text-muted">Com cobrança</dt><dd className="tabular">{entries.filter(entry => Number(entry.amountCents ?? 0) > 0).length}</dd></div>
      <div><dt className="text-muted">Sem cobrança adicional</dt><dd className="tabular">{entries.filter(entry => !(Number(entry.amountCents ?? 0) > 0)).length}</dd></div>
    </>}
    <div><dt className="text-muted">Situação</dt><dd>{hasClosing === false ? <span className="status status-NONE">Sem fechamento · Prévia</span> : <span className={`status status-${state}`}>{statuses.find(([code]) => code === state)?.[1] ?? state}</span>}</dd></div>
  </dl>;
}

export function CategoryLegend({ totals }) {
  return <ul className="category-legend" aria-label="Legenda das cores da participação por categoria">
    {[
      ['Normal', 'var(--color-band-normal)', totals.normalMinutes, 'faixa diurna padrão'],
      ['Extra', 'var(--color-accent)', totals.extraMinutes, 'faixa estendida'],
      ['Especial', 'var(--color-success)', totals.specialMinutes, 'noturno avançado, domingos e feriados']
    ].map(([label, color, minutes, meaning]) => <li key={label}>
      <span className="category-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
      <span><strong>{label}</strong><small>{hours(minutes)} · {share(minutes, totals.totalMinutes)}% · {meaning}</small></span>
    </li>)}
  </ul>;
}

const statuses = [
  ['DRAFT', 'Rascunho', 'Mês aberto para lançamentos e correções. O cálculo acompanha as alterações em tempo real.'],
  ['SENT', 'Enviado', 'Fechamento enviado ao cliente para conferência. O valor é congelado e novas alterações ficam bloqueadas.'],
  ['BILLED', 'Faturado', 'Nota emitida e cobrança registrada. O mês permanece congelado.'],
  ['PAID', 'Pago', 'Cobrança liquidada. O ciclo do mês está encerrado.']
];

export function StatusHelp({ state }) {
  return <details className="status-guide">
    <summary data-support-target="overview-status" className="status-guide-trigger" aria-label="Entenda as situações do fechamento">
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M8 7.2v4M8 4.8v.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      <span>Entenda as situações</span>
    </summary>
    <div className="status-guide-panel">
      <h3>Situações do fechamento</h3>
      <dl className="status-guide-list">
        {statuses.map(([code, label, meaning]) => <div key={code} className={code === state ? 'is-current' : undefined}>
          <dt><span className={`status status-${code}`}>{label}</span><strong>{label}</strong>{code === state && <em>atual</em>}</dt>
          <dd>{meaning}</dd>
        </div>)}
      </dl>
    </div>
  </details>;
}

export default function Overview({ shared }) {
  const { clientId, contractId, month, contracts, dataRevision, overviewBreakdownOpen, setOverviewBreakdownOpen } = shared;
  const [wizard, setWizard] = useState('');
  const dialog = useDialog();
  const success = message => { setWizard(''); dialog?.notify(message, 'Concluído'); };
  const [summary, setSummary] = useState(null);
  const [error, setError] = useErrorState();

  useEffect(() => {
    if (!contractId || !month) { setSummary(null); setError(''); return; }
    let alive = true;
    setSummary(null); setError('');
    api.summary(contractId, month).then(data => { if (alive) setSummary(data); }).catch(problem => { if (alive) setError(parameterError(problem)); });
    return () => { alive = false; };
  }, [contractId, month, dataRevision]);

  return (
    <section aria-labelledby="overview-title">
      <div className="module-head">
        <h1 id="overview-title">Visão geral</h1>
        <div className="flex items-center gap-3">
          <span>{monthLabel(month)}</span>
          <HelpButton moduleId="overview" />
        </div>
      </div>
      <div className="wizard-cards" aria-label="Ações assistidas">
        {[
          ['client', 'Novo cliente e contrato', 'Cadastre cliente, contrato e vigência inicial.'],
          ['entry', 'Novo lançamento', 'Registre um atendimento e confira a prévia.'],
          ['closing', 'Fechamento assistido', 'Revise o mês e avance o fechamento.']
        ].map(([id, title, description]) => <button key={id} type="button" data-support-target={'overview-'+id+'-wizard'} className="wizard-card" onClick={() => setWizard(id)}><strong>{title}</strong><span>{description}</span><span className="action-card-go">Abrir →</span></button>)}
      </div>
      <div className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-semibold text-text">Histórico</p>
          <p className="text-sm leading-relaxed text-soft">Consulte meses fechados, faturas externas e pagamentos de todos os clientes.</p>
        </div>
        <button data-support-target="overview-history" type="button" className="btn" onClick={() => shared.openModule('history')}>Abrir histórico</button>
      </div>
      {wizard === 'client' && <ClientContractWizard shared={shared} onClose={() => setWizard('')} onSuccess={success} />}
      {wizard === 'entry' && <EntryWizard shared={shared} onClose={() => setWizard('')} onSuccess={success} onClientWizard={() => setWizard('client')} />}
      {wizard === 'closing' && <ClosingWizard shared={shared} onClose={() => setWizard('')} onSuccess={success} />}
      <Scope shared={shared} />
      {contracts.length === 0 && (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
          Nenhum contrato cadastrado. Cadastre um cliente e um contrato em Parâmetros para começar os lançamentos.
        </p>
      )}
      {!summary && !error && contractId && month && <Loading />}
      {contractId && summary && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metrics.map(([label, key]) => (
              <article key={key} className="kpi">
                <h2 className="text-xs text-muted">{label}</h2>
                <p className="tabular mt-1 text-xl font-semibold">{hours(summary.totals[key])}</p>
                <p className="tabular text-xs text-muted">{share(summary.totals[key], summary.totals.totalMinutes)}% das horas</p>
              </article>
            ))}
            <article className="kpi border-success-line bg-success-bg">
              <h2 className="text-xs text-muted">Total</h2>
              <p className="tabular mt-1 text-xl font-semibold text-success">{brl(summary.totals.amountCents)}</p>
              <p className="tabular text-xs text-muted">Horas de faixas (líquidas): {hours(summary.totals.totalMinutes)} · {monthLabel(month)}</p>
            </article>
          </div>
          <p className="mb-4 text-sm leading-relaxed text-soft">Horas de faixas (líquidas) descontam refeições; horas registradas (brutas) são o tempo antes desse desconto. As faixas podem incluir visitas sem cobrança adicional e não incluem visitas sem vigência.</p>
          <BillingBreakdown breakdown={{ ...summary.breakdown, partsTotalCents: summary.partsTotalCents, parts: summary.parts }} total={summary.totals.amountCents} state={summary.hasClosing === false ? null : summary.state} hasClosing={summary.hasClosing !== false} onOpenEntries={() => shared.openModule('entries')} open={overviewBreakdownOpen} onOpenChange={setOverviewBreakdownOpen} />
          {summary.totals.totalMinutes === 0 && (summary.breakdown?.workedMinutes ?? 0) > 0 && (
            <p className="mb-4 rounded-lg border border-line px-4 py-3 text-xs text-muted">
              Sem vigência aplicada: {hours(summary.breakdown.workedMinutes)} registradas não entram nas faixas porque não há tarifa para classificá-las. Cadastre uma vigência em Parâmetros para ver a divisão normal/extra/especial.
            </p>
          )}
          <div className="panel mb-4 p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-muted"><span>Participação por categoria</span><span className="tabular">{summary.clientName}</span></div>
            {/* Santa Clara H4b: the bar speaks the legend's colours (Normal is the band blue, not
                the link blue), and a single category at 100% draws no bar at all — a one-colour
                bar carries no information; the legend below still reads it. */}
            {[summary.totals.normalMinutes, summary.totals.extraMinutes, summary.totals.specialMinutes].filter(minutes => minutes > 0).length > 1 && (
              <div className="flex h-3 overflow-hidden rounded-full bg-field" role="img" aria-label={`Normal ${share(summary.totals.normalMinutes, summary.totals.totalMinutes)}%, extra ${share(summary.totals.extraMinutes, summary.totals.totalMinutes)}%, especial ${share(summary.totals.specialMinutes, summary.totals.totalMinutes)}%`}>
                <span style={{ width: `${share(summary.totals.normalMinutes, summary.totals.totalMinutes)}%`, backgroundColor: 'var(--color-band-normal)' }} />
                <span className="bg-accent" style={{ width: `${share(summary.totals.extraMinutes, summary.totals.totalMinutes)}%` }} />
                <span className="bg-success" style={{ width: `${share(summary.totals.specialMinutes, summary.totals.totalMinutes)}%` }} />
              </div>
            )}
            <CategoryLegend totals={summary.totals} />
            <VisitCounts entries={summary.entries} state={summary.state} hasClosing={summary.hasClosing !== false} modality={summary.breakdown?.modality} />
            <StatusHelp state={summary.hasClosing === false ? null : summary.state} />
          </div>
          <ClientEvolution clientId={clientId} clientName={summary.clientName} dataRevision={dataRevision} />
        </>
      )}
    </section>
  );
}
