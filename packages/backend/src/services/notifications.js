import { randomUUID } from 'node:crypto';
import { businessDate } from './business-date.js';

// Notification rules are derived from the frozen closing data: a notification never recalculates
// an amount, it only points the administrator at a condition that needs attention.
const RULES = {
  OVERDUE: 'overdue_payment',
  DUE_SOON: 'payment_due_soon',
  UNCLOSED: 'missing_closing',
  MISMATCH: 'invoice_mismatch',
  SENT_NO_INVOICE: 'sent_without_invoice'
};

const isoDate = value => String(value ?? '').slice(0, 10);
const addDays = (date, days) => {
  const copy = new Date(`${date}T00:00:00Z`);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy.toISOString().slice(0, 10);
};
const brl = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents ?? 0) / 100);
const monthLabel = month => `${String(month).slice(5, 7)}/${String(month).slice(0, 4)}`;
const previousMonth = date => {
  const [year, month] = isoDate(date).split('-').map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
};
const monthEnd = month => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
};

// Collects the current conditions. Pure read: the caller decides when to persist them.
export function collectNotifications(db, today = businessDate()) {
  const items = [];
  const closings = db.prepare(
    `SELECT c.id, c.contract_id, c.month, c.state, c.due_date, c.invoice_number, c.invoice_total_cents,
            c.snapshot_json, t.client_id, clients.name AS client_name, t.contract_type
     FROM monthly_closings c
     JOIN contracts t ON t.id = c.contract_id
     JOIN clients ON clients.id = t.client_id
     WHERE c.state != 'DRAFT'`
  ).all();
  for (const row of closings) {
    let frozen = null;
    try { const value = JSON.parse(row.snapshot_json)?.totals?.amountCents; frozen = Number.isSafeInteger(value) && value >= 0 ? value : null; } catch { frozen = null; }
    if (row.due_date) {
      const due = isoDate(row.due_date);
      if (row.state !== 'PAID' && due < addDays(today, -30)) {
        items.push({
          key: `${RULES.OVERDUE}:${row.id}`, rule: RULES.OVERDUE, severity: 'danger', closingId: row.id,
          contractId: row.contract_id, clientId: row.client_id, clientName: row.client_name, month: row.month,
          title: 'Pagamento pendente há mais de 30 dias',
          message: `${row.client_name} · ${monthLabel(row.month)} venceu em ${due.split('-').reverse().join('/')}.`
        });
      } else if (row.state !== 'PAID' && due >= today && due <= addDays(today, 7)) {
        items.push({
          key: `${RULES.DUE_SOON}:${row.id}`, rule: RULES.DUE_SOON, severity: 'warning', closingId: row.id,
          contractId: row.contract_id, clientId: row.client_id, clientName: row.client_name, month: row.month,
          title: 'Pagamento próximo do vencimento',
          message: `${row.client_name} · ${monthLabel(row.month)} vence em ${due.split('-').reverse().join('/')}.`
        });
      }
    }
    if (frozen != null && row.invoice_total_cents != null && row.invoice_total_cents !== frozen) {
      items.push({
        key: `${RULES.MISMATCH}:${row.id}`, rule: RULES.MISMATCH, severity: 'warning', closingId: row.id,
        contractId: row.contract_id, clientId: row.client_id, clientName: row.client_name, month: row.month,
        title: 'Fatura externa difere do total calculado',
        message: `${row.client_name} · ${monthLabel(row.month)}: fatura ${brl(row.invoice_total_cents)} contra ${brl(frozen)} apurados.`
      });
    }
    // A sent closing without the registered external invoice is invisible to the rules above:
    // the due-date rules need a date (which only the invoice registration sets) and the mismatch
    // rule needs an invoice to compare. The condition mirrors the invoice_required guard of the
    // billing and payment endpoints exactly — the invoice counts as registered only with both
    // its number and its total — so this alert stands precisely while advancing is blocked.
    // SENT is the only state that can sit in this gap: billing refuses to move a closing to
    // BILLED without the invoice, payment requires BILLED, and the invoice itself can only be
    // registered or corrected with real values, never cleared. No due date is involved: the
    // pending state starts at sending, not at any deadline.
    const hasInvoice = Boolean(row.invoice_number) && row.invoice_total_cents != null;
    if (row.state === 'SENT' && !hasInvoice) {
      items.push({
        key: `${RULES.SENT_NO_INVOICE}:${row.id}`, rule: RULES.SENT_NO_INVOICE, severity: 'warning', closingId: row.id,
        contractId: row.contract_id, clientId: row.client_id, clientName: row.client_name, month: row.month,
        title: 'Fechamento enviado sem fatura externa',
        message: `${row.client_name} · ${monthLabel(row.month)}: fechamento enviado sem o registro da fatura externa${frozen != null ? ` · ${brl(frozen)} apurados` : ''}.`
      });
    }
  }

  // A month that ended without a closing is only actionable once the next month has started;
  // there is no stored closing-day configuration yet, so the rule starts on day one. It is only
  // actionable for a month a vigência (rate schedule) actually covered: without a vigência there
  // is no priced period to close, so a contract registered mid-month is not chased for the month
  // before its first vigência, nor after its last one ended. A vigência covering only part of the
  // month still makes that month actionable, because the closing summarizes the whole month.
  const missingMonth = previousMonth(today);
  const contracts = db.prepare(
    `SELECT t.id, t.client_id, t.contract_type, t.billing_mode, clients.name AS client_name
     FROM contracts t JOIN clients ON clients.id = t.client_id
     WHERE t.deleted_at IS NULL AND clients.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM monthly_closings c WHERE c.contract_id = t.id AND c.month = ?)
       AND EXISTS (SELECT 1 FROM rate_schedules r WHERE r.contract_id = t.id
         AND r.effective_from <= ? AND (r.effective_to IS NULL OR r.effective_to >= ?))`
  ).all(missingMonth, monthEnd(missingMonth), `${missingMonth}-01`);
  for (const row of contracts) {
    items.push({
      key: `${RULES.UNCLOSED}:${row.id}:${missingMonth}`, rule: RULES.UNCLOSED, severity: 'warning', closingId: null,
      contractId: row.id, clientId: row.client_id, clientName: row.client_name, month: missingMonth,
      title: 'Contrato sem fechamento',
      // The client alone is ambiguous: one client may hold several contracts, and two open alerts
      // with identical text cannot be told apart by the administrator reading them.
      message: `${row.client_name} · ${contractSummary(row)} não tem fechamento em ${monthLabel(missingMonth)}.`
    });
  }
  return items;
}

// One short, stable way to name a contract inside operator-facing text.
function contractSummary(row) {
  const kind = row.contract_type === 'FIXED_MONTHLY' ? 'Mensal fixo'
    : row.billing_mode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono'
    : 'Por hora';
  return `contrato ${String(row.id).slice(0, 8)} (${kind})`;
}

// Materializes the conditions with a stable key: refreshing never duplicates and never revives a
// condition the administrator dismissed for the same entity and period.
export function refreshNotifications(db, today) {
  const items = collectNotifications(db, today);
  const timestamp = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO notifications (id, key, rule, severity, closing_id, contract_id, client_id, month, title, message, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(key) DO UPDATE SET severity = excluded.severity, title = excluded.title, message = excluded.message, updated_at = excluded.updated_at, resolved_at = NULL
     WHERE notifications.dismissed_at IS NULL`
  );
  // A condition that no longer holds is resolved, never left open: the center must show current
  // pending work, not the history of what was once pending. The stale set is computed in JS and
  // each row resolved by key, so the statement never carries one bound variable per condition.
  const currentKeys = new Set(items.map(item => item.key));
  const open = db.prepare('SELECT id, key FROM notifications WHERE resolved_at IS NULL').all();
  const stale = open.filter(row => !currentKeys.has(row.key));
  const resolve = db.prepare('UPDATE notifications SET resolved_at = ? WHERE id = ?');
  db.transaction(() => {
    for (const item of items) insert.run(randomUUID(), item.key, item.rule, item.severity, item.closingId, item.contractId, item.clientId, item.month, item.title, item.message, timestamp, timestamp);
    for (const row of stale) resolve.run(timestamp, row.id);
  })();
  return items.length;
}

export function mapNotification(row) {
  return {
    id: row.id, key: row.key, rule: row.rule, severity: row.severity,
    closingId: row.closing_id ?? null, contractId: row.contract_id ?? null, clientId: row.client_id ?? null,
    month: row.month ?? null, title: row.title, message: row.message,
    createdAt: row.created_at, dismissedAt: row.dismissed_at ?? null
  };
}

export const notificationRules = RULES;
