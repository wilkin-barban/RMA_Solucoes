import { calculateVisit, summarizeVisits } from '@rma/contracts';

const toSchedule = row => ({
  normalStart: row.normal_start, normalEnd: row.normal_end, extraEnd: row.extra_end,
  normalRateCents: row.normal_rate_cents, extraRateCents: row.extra_rate_cents, specialRateCents: row.special_rate_cents,
  lunchMinutes: row.lunch_minutes, dinnerMinutes: row.dinner_minutes
});

export function resolveSchedule(db, contractId, date) {
  const row = db.prepare(`SELECT * FROM rate_schedules WHERE contract_id = ? AND effective_from <= ?
    AND (effective_to IS NULL OR effective_to >= ?) ORDER BY effective_from DESC LIMIT 1`).get(contractId, date, date);
  if (!row) throw Object.assign(new Error('No rate schedule covers this date'), { statusCode: 409, code: 'missing_rate_schedule' });
  return toSchedule(row);
}

export function priorVisitCount(db, contractId, date, excludeId = null) {
  const month = date.slice(0, 7);
  return db.prepare(`SELECT count(*) AS total FROM service_entries WHERE contract_id = ? AND attendance = 'BILLED'
    AND date >= ? AND date <= ? AND id != ? AND date < ?`).get(contractId, `${month}-01`, `${month}-31`, excludeId ?? '', date).total;
}

export function calculateEntry(db, contractId, entry) {
  const schedule = resolveSchedule(db, contractId, entry.date);
  const holiday = entry.holiday === 1 || Boolean(db.prepare('SELECT 1 FROM holidays WHERE date = ?').get(entry.date));
  const result = calculateVisit({
    date: entry.date, start: entry.start_time, end: entry.end_time, attendance: entry.attendance,
    billingMode: entry.billing_mode, priorVisits: priorVisitCount(db, contractId, entry.date, entry.id),
    includedVisits: entry.included_visits, holidays: holiday ? [entry.date] : [],
    lunch: entry.lunch === 1, dinner: entry.dinner === 1
  }, schedule);
  return { ...result, holiday };
}

export function summarizeMonth(db, contractId, month) {
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
  if (!contract) throw Object.assign(new Error('Contract not found'), { statusCode: 404, code: 'contract_not_found' });
  const closing = db.prepare('SELECT * FROM monthly_closings WHERE contract_id = ? AND month = ?').get(contractId, month);
  if (closing?.snapshot_json) return JSON.parse(closing.snapshot_json);
  const entries = db.prepare(`SELECT e.*, c.billing_mode, c.included_visits FROM service_entries e
    JOIN contracts c ON c.id = e.contract_id WHERE e.contract_id = ? AND e.date >= ? AND e.date <= ?
    ORDER BY e.date, e.created_at, e.id`).all(contractId, `${month}-01`, `${month}-31`);
  const calculated = entries.map(entry => ({ id: entry.id, date: entry.date, attendance: entry.attendance, ...calculateEntry(db, contractId, entry) }));
  const terms = { billingMode: contract.billing_mode, retainerFeeCents: contract.retainer_fee_cents };
  const totals = summarizeVisits(calculated.map(({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents }) => ({ normalMinutes, extraMinutes, specialMinutes, totalMinutes, amountCents })), terms);
  return { contractId, month, state: closing?.state ?? 'DRAFT', entries: calculated, totals };
}
