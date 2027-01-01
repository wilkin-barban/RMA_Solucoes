import { brl, dateBR, holidayNames, hours, visitDays, visitDaysReading } from '../format.js';

/**
 * One visit's own calculation, the presentation Lançamentos and Fechamento
 * share: date, window, registered hours, how the visit reads under the
 * contract's modality, its value and the parts changed in it. Extracted from
 * Overview.jsx (01/01/2027) so the «Detalhe» of the Evolução do cliente renders
 * the month's visits through this very component instead of a second reading.
 */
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
