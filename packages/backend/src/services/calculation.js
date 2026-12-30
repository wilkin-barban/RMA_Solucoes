import { calculateVisit, summarizeVisits } from '@rma/contracts';

const toSchedule = row => ({
  id: row.id, effectiveFrom: row.effective_from,
  normalStart: row.normal_start, normalEnd: row.normal_end, extraEnd: row.extra_end,
  normalRateCents: row.normal_rate_cents, extraRateCents: row.extra_rate_cents, specialRateCents: row.special_rate_cents,
  lunchMinutes: row.lunch_minutes, dinnerMinutes: row.dinner_minutes
});

export function resolveSchedule(db, contractId, date) {
  const row = db.prepare(`SELECT * FROM rate_schedules WHERE contract_id = ? AND effective_from <= ?
    AND (effective_to IS NULL OR effective_to >= ?) ORDER BY effective_from DESC, created_at DESC, id DESC LIMIT 1`).get(contractId, date, date);
  if (!row) throw Object.assign(new Error(`Não há vigência de tarifas para ${date}; cadastre uma vigência que cubra a data da visita e tente novamente.`), { statusCode: 409, code: 'missing_rate_schedule', detail: `Não há vigência de tarifas para ${date}; cadastre uma vigência que cubra a data da visita e tente novamente.` });
  return toSchedule(row);
}

/** Counts BILLED visits of the same month that precede this visit by date, then insertion order (rowid). */
export function priorVisitCount(db, contractId, date, { id = '' } = {}) {
  const month = date.slice(0, 7);
  const rowid = id ? db.prepare('SELECT rowid AS seq FROM service_entries WHERE id = ?').get(id)?.seq ?? null : null;
  return db.prepare(`SELECT count(*) AS total FROM service_entries WHERE contract_id = ? AND attendance = 'BILLED'
    AND date >= ? AND date <= ? AND (date < ? OR (date = ? AND (? IS NULL OR rowid < ?)))`)
    .get(contractId, `${month}-01`, `${month}-31`, date, date, rowid, rowid).total;
}

export function calculateEntry(db, contractId, entry) {
  const contract = db.prepare('SELECT billing_mode, included_visits, contract_type FROM contracts WHERE id = ?').get(contractId);
  if (!contract) throw Object.assign(new Error('Contrato não encontrado.'), { statusCode: 404, code: 'contract_not_found', detail: 'Confira o contrato selecionado e tente novamente.' });
  if (entry.attendance !== 'ABSENCE' && (!entry.start_time || !entry.end_time)) {
    throw Object.assign(new Error('A visita precisa de horários de início e fim.'), { statusCode: 422, code: 'invalid_visit_times', detail: 'Informe os horários de início e fim da visita e tente novamente.' });
  }
  const priorVisits = priorVisitCount(db, contractId, entry.date, { id: entry.id });
  const included = entry.attendance === 'BILLED' && (contract.contract_type === 'FIXED_MONTHLY' ? entry.charge_treatment === 'INCLUDED' : contract.billing_mode === 'RETAINER_WITH_INCLUDED_VISITS' && priorVisits < contract.included_visits);
  let schedule = null;
  if (entry.attendance !== 'ABSENCE') {
    try { schedule = resolveSchedule(db, contractId, entry.date); }
    catch (problem) {
      const optional = problem.code === 'missing_rate_schedule' && (included || entry.attendance === 'UNBILLED_SERVICE');
      if (!optional) throw problem;
    }
  }
  const nextDate = new Date(Date.parse(`${entry.date}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
  const holidays = db.prepare('SELECT date FROM holidays WHERE enabled = 1 AND date IN (?, ?)').all(entry.date, nextDate).map(row => row.date);
  const calendarEntry = db.prepare('SELECT enabled FROM holidays WHERE date = ?').get(entry.date);
  const legacyHoliday = entry.holiday_legacy === 1 && entry.holiday === 1 && !calendarEntry;
  if (legacyHoliday) holidays.push(entry.date);
  const holiday = holidays.includes(entry.date);
  // Without an applied schedule there are no defensible time-band or meal deductions.
  const result = schedule ? calculateVisit({
    date: entry.date, start: entry.start_time ?? undefined, end: entry.end_time ?? undefined, attendance: entry.attendance,
    billingMode: contract.contract_type === 'FIXED_MONTHLY' ? 'HOURLY_FROM_FIRST_VISIT' : contract.billing_mode, priorVisits,
    includedVisits: contract.included_visits, holidays,
    lunch: entry.lunch === 1, dinner: entry.dinner === 1,
    ...(entry.lunch_minutes_explicit !== 1 || entry.lunch_minutes == null ? {} : { lunchMinutes: entry.lunch_minutes }),
    ...(entry.dinner_minutes_explicit !== 1 || entry.dinner_minutes == null ? {} : { dinnerMinutes: entry.dinner_minutes })
  }, Object.fromEntries(Object.entries(schedule).filter(([key]) => key !== 'id' && key !== 'effectiveFrom'))) : { normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, totalMinutes: 0, amountCents: 0 };
  const workedMinutes = entry.attendance !== 'ABSENCE' && entry.start_time && entry.end_time
    ? (() => { const [sh, sm] = entry.start_time.split(':').map(Number); const [eh, em] = entry.end_time.split(':').map(Number); const raw = eh * 60 + em - (sh * 60 + sm); return raw <= 0 ? raw + 1440 : raw; })()
    : 0;
  return { ...result, amountCents: included ? 0 : result.amountCents, included, schedule, holiday, workedMinutes };
}

export function summarizeMonth(db, contractId, month) {
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
  if (!contract) throw Object.assign(new Error('Contrato não encontrado.'), { statusCode: 404, code: 'contract_not_found', detail: 'Confira o contrato selecionado e tente novamente.' });
  const closing = db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ? AND month = ?').get(contractId, month);
  // DRAFT stays live; only a closing that left DRAFT is a frozen snapshot. The state always comes
  // from the closing row: the snapshot keeps the numbers frozen at creation time, when the month
  // was still a draft, so its own `state` field is history, not the current situation.
  if (closing?.snapshot_json && closing.state !== 'DRAFT') return { ...JSON.parse(closing.snapshot_json), state: closing.state, hasClosing: true };
  const entries = db.prepare(`SELECT * FROM service_entries WHERE contract_id = ? AND date >= ? AND date <= ?
    ORDER BY date, created_at, id`).all(contractId, `${month}-01`, `${month}-31`);
  const calculated = entries.map(entry => ({ id: entry.id, date: entry.date, start: entry.start_time, end: entry.end_time, attendance: entry.attendance, ...calculateEntry(db, contractId, entry) }));
  // The month's fee (the fixed mensalidade, or the retainer's abono) is money
  // of the month only when a vigência covers some day of it: a contract whose
  // vigência has not started yet, or has already ended, bills no fee for the
  // month — the Android audit of 30/12/2026 (H2) found December presenting a
  // R$ 1.500,00 «Total do mês» for a contract encerrado in October, and the
  // Dashboard summing it. A vigência that covers part of the month carries
  // the whole fee: the system has no prorating. The breakdown reports the
  // same zero, so every client's composition (fee + visits + parts) keeps
  // reconciling with the total.
  const feeApplies = db.prepare(`SELECT 1 AS covered FROM rate_schedules WHERE contract_id = ?
    AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?) LIMIT 1`)
    .get(contractId, `${month}-31`, `${month}-01`) != null;
  const terms = contract.contract_type === 'FIXED_MONTHLY' ? { billingMode: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0 } : { billingMode: contract.billing_mode, retainerFeeCents: feeApplies ? contract.retainer_fee_cents : 0 };
  const totals = summarizeVisits(calculated.map(({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents }) => ({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents })), terms);
  if (contract.contract_type === 'FIXED_MONTHLY' && feeApplies) totals.amountCents += contract.monthly_fee_cents;
  const parts = db.prepare(`SELECT p.id, p.entry_id AS entryId, p.equipment_id AS equipmentId, p.name, p.cost_cents AS costCents
    FROM parts p JOIN service_entries e ON e.id = p.entry_id WHERE e.contract_id = ? AND e.date >= ? AND e.date <= ? ORDER BY e.date, p.created_at, p.id`).all(contractId, `${month}-01`, `${month}-31`);
  const partsTotalCents = parts.reduce((sum, part) => sum + part.costCents, 0);
  totals.amountCents += partsTotalCents;
  const bands = Object.fromEntries(['normal', 'extra', 'special'].map(name => {
    const rates = new Set();
    let minutes = 0, weighted = 0;
    for (const visit of calculated) {
      if (!visit.schedule) continue;
      const count = visit[`${name}Minutes`], rate = visit.schedule[`${name}RateCents`];
      minutes += count;
      if (count) rates.add(rate);
      // Minutes cover every visit with a schedule, but a band value must never
      // charge again what a quota already pays: fixed extras and retainer
      // excess visits only. An hourly month has no quota, so it keeps valuing
      // every scheduled minute as a reference.
      const quota = contract.contract_type === 'FIXED_MONTHLY' || contract.billing_mode === 'RETAINER_WITH_INCLUDED_VISITS';
      if (!quota || (visit.attendance === 'BILLED' && !visit.included)) weighted += count * rate;
    }
    return [name, { minutes, rateCents: rates.size === 1 ? [...rates][0] : null, ...(rates.size > 1 ? { mixedRates: true } : {}), amountCents: Math.floor((weighted + 30) / 60) }];
  }));
  // Bands are rounded once per month; totals and visits are authoritative because
  // their per-visit rounding can make the sum of band amounts differ.
  const breakdown = { modality: contract.contract_type === 'FIXED_MONTHLY' ? 'FIXED_MONTHLY' : contract.billing_mode, retainerFeeCents: contract.contract_type === 'FIXED_MONTHLY' ? 0 : (feeApplies ? contract.retainer_fee_cents : 0),
    ...(contract.contract_type === 'FIXED_MONTHLY' ? { fixedFeeCents: feeApplies ? contract.monthly_fee_cents : 0 } : {}),
    includedVisits: contract.included_visits, includedUsed: calculated.filter(v => v.included).length,
    workedMinutes: calculated.reduce((sum, visit) => sum + (visit.workedMinutes ?? 0), 0),
    excessVisits: calculated.filter(v => v.attendance === 'BILLED' && !v.included).length,
    rounding: 'per-visit-half-up', bands, visits: calculated };
  // `state` keeps its compatibility reading for older clients; `hasClosing` is the additive truth
  // the panel prints, so a month with no closing is a preview, never a draft (auditoria 17/12, H9).
  return { contractId, month, state: closing?.state ?? 'DRAFT', hasClosing: Boolean(closing), entries: calculated, parts, partsTotalCents, totals, breakdown };
}
