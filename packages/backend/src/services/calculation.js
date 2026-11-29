import { calculateVisit, summarizeVisits } from '@rma/contracts';

const toSchedule = row => ({
  normalStart: row.normal_start, normalEnd: row.normal_end, extraEnd: row.extra_end,
  normalRateCents: row.normal_rate_cents, extraRateCents: row.extra_rate_cents, specialRateCents: row.special_rate_cents,
  lunchMinutes: row.lunch_minutes, dinnerMinutes: row.dinner_minutes
});

export function resolveSchedule(db, contractId, date) {
  const row = db.prepare(`SELECT * FROM rate_schedules WHERE contract_id = ? AND effective_from <= ?
    AND (effective_to IS NULL OR effective_to >= ?) ORDER BY effective_from DESC, created_at DESC, id DESC LIMIT 1`).get(contractId, date, date);
  if (!row) throw Object.assign(new Error('No rate schedule covers this date'), { statusCode: 409, code: 'missing_rate_schedule' });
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
  const contract = db.prepare('SELECT billing_mode, included_visits FROM contracts WHERE id = ?').get(contractId);
  if (!contract) throw Object.assign(new Error('Contract not found'), { statusCode: 404, code: 'contract_not_found' });
  if (entry.attendance !== 'ABSENCE' && (!entry.start_time || !entry.end_time)) {
    throw Object.assign(new Error('Billable visits require start and end times'), { statusCode: 422, code: 'invalid_visit_times' });
  }
  const schedule = entry.attendance === 'ABSENCE' && (!entry.start_time || !entry.end_time)
    ? { normalStart: '00:00', normalEnd: '00:01', extraEnd: '00:02', normalRateCents: 0, extraRateCents: 0, specialRateCents: 0, lunchMinutes: 0, dinnerMinutes: 0 }
    : resolveSchedule(db, contractId, entry.date);
  const holiday = entry.holiday === 1 || Boolean(db.prepare('SELECT 1 FROM holidays WHERE date = ?').get(entry.date));
  const result = calculateVisit({
    date: entry.date, start: entry.start_time ?? undefined, end: entry.end_time ?? undefined, attendance: entry.attendance,
    billingMode: contract.billing_mode, priorVisits: priorVisitCount(db, contractId, entry.date, { id: entry.id }),
    includedVisits: contract.included_visits, holidays: holiday ? [entry.date] : [],
    lunch: entry.lunch === 1, dinner: entry.dinner === 1
  }, schedule);
  return { ...result, holiday };
}

export function summarizeMonth(db, contractId, month) {
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
  if (!contract) throw Object.assign(new Error('Contract not found'), { statusCode: 404, code: 'contract_not_found' });
  const closing = db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ? AND month = ?').get(contractId, month);
  if (closing?.snapshot_json) return JSON.parse(closing.snapshot_json);
  const entries = db.prepare(`SELECT * FROM service_entries WHERE contract_id = ? AND date >= ? AND date <= ?
    ORDER BY date, created_at, id`).all(contractId, `${month}-01`, `${month}-31`);
  const calculated = entries.map(entry => ({ id: entry.id, date: entry.date, attendance: entry.attendance, ...calculateEntry(db, contractId, entry) }));
  const terms = { billingMode: contract.billing_mode, retainerFeeCents: contract.retainer_fee_cents };
  const totals = summarizeVisits(calculated.map(({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents }) => ({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents })), terms);
  return { contractId, month, state: closing?.state ?? 'DRAFT', entries: calculated, totals };
}
