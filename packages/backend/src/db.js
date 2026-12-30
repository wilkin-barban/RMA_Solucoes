import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { seedCuritibaHolidays } from './holidays.js';

// Only SQL expressions supplied by our code are passed here, never user input.
export const cnpjKeySql = expression => `upper(replace(replace(replace(replace(${expression}, '.', ''), '/', ''), '-', ''), ' ', ''))`;

// Called under the migration or client-write IMMEDIATE transaction.
export function ensureClientCnpjProtection(db) {
  const key = cnpjKeySql('cnpj'), incoming = cnpjKeySql('NEW.cnpj');
  const duplicate = db.prepare(`SELECT 1 FROM clients WHERE deleted_at IS NULL AND cnpj IS NOT NULL GROUP BY ${key} HAVING count(*) > 1 LIMIT 1`).get();
  if (!duplicate) {
    // An index created before the alphanumeric CNPJ compared the raw text, so a
    // lowercase legacy spelling could slip past it; rebuild it on the folded key.
    const existing = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'clients_live_cnpj_normalized_unique'`).get();
    if (existing && !/upper\s*\(/i.test(existing.sql ?? '')) db.exec('DROP INDEX clients_live_cnpj_normalized_unique');
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS clients_live_cnpj_normalized_unique ON clients (${key}) WHERE deleted_at IS NULL AND cnpj IS NOT NULL`);
    return;
  }
  // During remediation enforce the same invariant for future writes, including non-API writers.
  const clash = `NEW.deleted_at IS NULL AND NEW.cnpj IS NOT NULL AND EXISTS (SELECT 1 FROM clients WHERE deleted_at IS NULL AND id != NEW.id AND ${key} = ${incoming})`;
  const guard = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'clients_cnpj_guard_insert'`).get();
  if (guard && !/upper\s*\(/i.test(guard.sql ?? '')) db.exec('DROP TRIGGER clients_cnpj_guard_insert; DROP TRIGGER IF EXISTS clients_cnpj_guard_update');
  db.exec(`CREATE TRIGGER IF NOT EXISTS clients_cnpj_guard_insert BEFORE INSERT ON clients WHEN ${clash} BEGIN SELECT RAISE(ABORT, 'cnpj_already_used'); END;
    CREATE TRIGGER IF NOT EXISTS clients_cnpj_guard_update BEFORE UPDATE OF cnpj, deleted_at ON clients WHEN ${clash} AND (OLD.deleted_at IS NOT NULL OR ${cnpjKeySql('OLD.cnpj')} IS NOT ${incoming}) BEGIN SELECT RAISE(ABORT, 'cnpj_already_used'); END`);
}

const schema = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, auth_version INTEGER NOT NULL DEFAULT 0,
  mfa_secret TEXT, mfa_enabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE mfa_recovery_codes (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 1, batch_id TEXT
);
CREATE TABLE device_keys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL, label TEXT, created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT,
  UNIQUE (user_id, public_key)
);
CREATE INDEX device_keys_user ON device_keys(user_id);
CREATE TABLE device_reset_challenges (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_id TEXT NOT NULL REFERENCES device_keys(id) ON DELETE CASCADE,
  nonce_hash TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX device_reset_challenges_user ON device_reset_challenges(user_id, key_id);
CREATE TABLE rate_limits (scope TEXT NOT NULL, key_hash TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (scope, key_hash));
CREATE INDEX rate_limits_expires_at ON rate_limits(expires_at);
CREATE INDEX mfa_recovery_codes_user ON mfa_recovery_codes(user_id);
CREATE TABLE refresh_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, revoked_at TEXT,
  replaced_by TEXT, reuse_detected_at TEXT, session_started_at TEXT, created_at TEXT NOT NULL,
  session_id TEXT, revoked_reason TEXT, legacy_adopted_at TEXT, legacy_grace_until TEXT,
  legacy_origin TEXT, legacy_origin_at TEXT, closed_via_token_hash TEXT
);
CREATE TABLE clients (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE contracts (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id),
  billing_mode TEXT NOT NULL CHECK (billing_mode IN ('HOURLY_FROM_FIRST_VISIT','RETAINER_WITH_INCLUDED_VISITS')),
  included_visits INTEGER NOT NULL DEFAULT 0 CHECK (included_visits >= 0),
  retainer_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (retainer_fee_cents >= 0),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE rate_schedules (
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES contracts(id),
  effective_from TEXT NOT NULL, effective_to TEXT,
  normal_start TEXT NOT NULL, normal_end TEXT NOT NULL, extra_end TEXT NOT NULL,
  normal_rate_cents INTEGER NOT NULL CHECK (normal_rate_cents >= 0),
  extra_rate_cents INTEGER NOT NULL CHECK (extra_rate_cents >= 0),
  special_rate_cents INTEGER NOT NULL CHECK (special_rate_cents >= 0),
  lunch_minutes INTEGER NOT NULL DEFAULT 60 CHECK (lunch_minutes >= 0),
  dinner_minutes INTEGER NOT NULL DEFAULT 60 CHECK (dinner_minutes >= 0),
  created_at TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE holidays (
  date TEXT PRIMARY KEY, name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('national','state','municipal')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)
);
CREATE TABLE equipments (
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id),
  name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'other', created_at TEXT NOT NULL
);
CREATE TABLE service_entries (
  id TEXT PRIMARY KEY, client_uuid TEXT NOT NULL UNIQUE,
  contract_id TEXT NOT NULL REFERENCES contracts(id), date TEXT NOT NULL,
  attendance TEXT NOT NULL CHECK (attendance IN ('BILLED','UNBILLED_SERVICE','ABSENCE')),
  start_time TEXT, end_time TEXT,
  lunch INTEGER NOT NULL DEFAULT 0, dinner INTEGER NOT NULL DEFAULT 0,
  holiday INTEGER NOT NULL DEFAULT 0, note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (attendance = 'ABSENCE' OR (start_time IS NOT NULL AND end_time IS NOT NULL))
);
CREATE TABLE entry_equipments (
  entry_id TEXT NOT NULL REFERENCES service_entries(id) ON DELETE CASCADE,
  equipment_id TEXT NOT NULL REFERENCES equipments(id),
  PRIMARY KEY (entry_id, equipment_id)
);
CREATE TABLE entry_materials (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES service_entries(id) ON DELETE CASCADE,
  description TEXT NOT NULL, quantity REAL NOT NULL CHECK (quantity > 0), unit_price_cents INTEGER
);
CREATE TABLE entry_attachments (
  id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES service_entries(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, content_type TEXT NOT NULL, stored_path TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE monthly_closings (
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES contracts(id),
  month TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('DRAFT','SENT','BILLED','PAID')),
  snapshot_json TEXT, locked_at TEXT, reopened_reason TEXT, reopened_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (contract_id, month)
);
CREATE TABLE closing_events (
  id TEXT PRIMARY KEY, closing_id TEXT NOT NULL REFERENCES monthly_closings(id) ON DELETE CASCADE,
  action TEXT NOT NULL, from_state TEXT, to_state TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL
);
CREATE INDEX entry_contract_date ON service_entries(contract_id, date);
CREATE INDEX rates_contract_from ON rate_schedules(contract_id, effective_from);
CREATE INDEX tokens_user ON refresh_tokens(user_id);
CREATE INDEX tokens_session ON refresh_tokens(session_id);
`;

const closingPaymentsTable = `CREATE TABLE closing_payments (
  id TEXT PRIMARY KEY,
  closing_id TEXT NOT NULL REFERENCES monthly_closings(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'LEGACY_PAID', 'LEGACY_AMBIGUOUS')),
  amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents >= 0),
  payer_cnpj TEXT CHECK (source <> 'MANUAL' OR (payer_cnpj IS NOT NULL AND length(payer_cnpj) = 14)),
  pix_reference TEXT,
  paid_at TEXT,
  paid_by TEXT,
  note TEXT,
  invoice_number TEXT,
  invoice_total_cents INTEGER CHECK (invoice_total_cents IS NULL OR invoice_total_cents >= 0),
  frozen_total_cents INTEGER CHECK (frozen_total_cents IS NULL OR frozen_total_cents >= 0),
  /* Append sequence of this history row. Never derived from externally supplied dates. */
  sequence INTEGER NOT NULL,
  created_at TEXT,
  CHECK (source <> 'MANUAL' OR (amount_cents IS NOT NULL AND payer_cnpj IS NOT NULL AND pix_reference IS NOT NULL AND paid_at IS NOT NULL))
)`;

/**
 * Canonical PIX reference form used for every comparison: JavaScript whitespace trimming
 * (which covers tabs, newlines and non-breaking spaces) then case folding. Stored historical
 * values are compared through this rule but never rewritten.
 */
export const normalizePixReference = value => (typeof value === 'string' ? value.trim().toLocaleLowerCase('pt-BR') : '');

const manualReferenceIndex = `CREATE UNIQUE INDEX IF NOT EXISTS closing_payments_manual_pix_reference ON closing_payments(pix_reference COLLATE NOCASE) WHERE source = 'MANUAL'`;
const legacyClosingIndex = `CREATE UNIQUE INDEX IF NOT EXISTS closing_payments_legacy_closing ON closing_payments(closing_id) WHERE source <> 'MANUAL'`;
// Sequence must be unique so append order is unambiguous. A new index name keeps the change
// additive: a pre-existing non-unique index is left in place and reported as incompatible.
const sequenceUniqueIndex = `CREATE UNIQUE INDEX IF NOT EXISTS closing_payments_sequence_unique ON closing_payments(sequence)`;
const paymentRegistryTable = `CREATE TABLE IF NOT EXISTS closing_payment_ids (
  closing_id TEXT PRIMARY KEY REFERENCES monthly_closings(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL UNIQUE,
  created_at TEXT
)`;

/** SQL-valid, deterministic id for imported legacy evidence: inherently UUID-shaped (not
 * parsed against input ids) and stable across restarts. Collisions with ids that already
 * exist are resolved inside the insertion transaction, never by overwriting the owner. */
const derivedLegacyId = (closingId, salt = '') => {
  const hash = createHash('sha256').update(`rma-legacy-payment:${salt}${closingId}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};
export const legacyPaymentId = closingId => derivedLegacyId(closingId);

/** Provenance of imported legacy evidence: a PAID closing proves a payment happened even
 * when every paid_* field is null; paid_* data on another state is preserved as ambiguous. */
export const legacyPaymentSource = row => row.state === 'PAID' ? 'LEGACY_PAID' : 'LEGACY_AMBIGUOUS';

/** History values imported from a closing: exact stored values only, nulls included. */
export const legacyPaymentValues = row => ({
  source: legacyPaymentSource(row),
  amountCents: row.paid_amount_cents ?? null,
  payerCnpj: row.payer_cnpj ?? null,
  pixReference: row.pix_reference ?? null,
  paidAt: row.paid_at ?? null,
  paidBy: row.paid_by ?? null,
  note: row.payment_note ?? null,
  invoiceNumber: null,
  invoiceTotalCents: null,
  frozenTotalCents: null,
  createdAt: row.paid_at ?? null
});

const hasLegacyPaymentData = row => ['paid_at', 'paid_by', 'payer_cnpj', 'pix_reference', 'paid_amount_cents', 'payment_note'].some(field => row[field] != null);
export const hasLegacyEvidence = row => row.state === 'PAID' || hasLegacyPaymentData(row);

/**
 * Incompatible pre-existing payment tables are refused, never rebuilt: the interim shapes only
 * ever existed in uncommitted code. Compatibility is decided from SQLite metadata (columns,
 * nullability, primary key, foreign key, provenance constraint, required indexes) so a table
 * that cannot safely receive history is rejected before anything is written.
 */
const requiredPaymentColumns = {
  id: false, closing_id: false, source: false, amount_cents: true, payer_cnpj: true, pix_reference: true,
  paid_at: true, paid_by: true, note: true, invoice_number: true, invoice_total_cents: true,
  frozen_total_cents: true, sequence: false, created_at: true
};

const paymentIndexSql = name => `CREATE INDEX IF NOT EXISTS ${name}`;

function paymentIncompatibility(db, columns) {
  const problems = [];
  const missing = Object.keys(requiredPaymentColumns).filter(name => !columns.includes(name));
  if (missing.length) problems.push(`missing columns: ${missing.join(', ')}`);
  const info = db.pragma('table_info(closing_payments)');
  for (const [name, nullable] of Object.entries(requiredPaymentColumns)) {
    const column = info.find(entry => entry.name === name);
    if (!column) continue;
    const requiredNotNull = !nullable || name === 'sequence';
    if (requiredNotNull && column.notnull === 0 && column.pk === 0) problems.push(`column ${name} must be NOT NULL`);
  }
  if (!info.some(column => column.name === 'id' && column.pk === 1)) problems.push('id must be the primary key');
  const foreignKeys = db.pragma('foreign_key_list(closing_payments)');
  const closingForeignKey = foreignKeys.find(key => key.table === 'monthly_closings' && key.from === 'closing_id');
  if (!closingForeignKey) problems.push('closing_id must reference monthly_closings(id)');
  else if (String(closingForeignKey.on_delete ?? '').toUpperCase() !== 'CASCADE') problems.push('closing_id foreign key must cascade on delete');
  const { sql = '' } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'closing_payments'").get() ?? {};
  if (!/source\s+IN\s*\(\s*'MANUAL'\s*,\s*'LEGACY_PAID'\s*,\s*'LEGACY_AMBIGUOUS'\s*\)/.test(sql)) problems.push('source must be constrained to MANUAL, LEGACY_PAID and LEGACY_AMBIGUOUS');
  const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'closing_payments' AND sql IS NOT NULL").all();
  const hasIndex = pattern => indexes.some(index => pattern.test(index.sql));
  if (!hasIndex(/CREATE\s+UNIQUE\s+INDEX[\s\S]*\(\s*pix_reference\s+COLLATE\s+NOCASE\s*\)[\s\S]*WHERE\s+source\s*=\s*'MANUAL'/i)) problems.push('manual PIX reference must have a unique case-insensitive partial index');
  if (!hasIndex(/CREATE\s+UNIQUE\s+INDEX[\s\S]*\(\s*closing_id\s*\)[\s\S]*WHERE\s+source\s*<>\s*'MANUAL'/i)) problems.push('one legacy entry per closing must be enforced by a unique partial index');
  const sequenceUnique = indexes.some(index => index.sql && /CREATE\s+UNIQUE\s+INDEX[\s\S]*\(\s*sequence\s*\)/i.test(index.sql))
    || db.pragma('index_list(closing_payments)').some(index => index.unique === 1 && db.pragma(`index_info(${index.name})`).some(column => column.name === 'sequence'));
  if (!sequenceUnique) problems.push('payment sequence must have a unique index');
  return problems;
}

function assertCompatiblePaymentHistory(db, columns) {
  const problems = paymentIncompatibility(db, columns);
  if (!problems.length) return;
  throw Object.assign(new Error(`closing_payments has an incompatible schema; refusing to migrate. Problems: ${problems.join('; ')}. No table, row, index or trigger was changed.`), {
    code: 'payment_history_incompatible', reason: 'incompatible_payment_history', problems
  });
}

/** Registry shape is validated before any write, exactly like the payment table. */
const registryRequiredColumns = { closing_id: false, payment_id: false, created_at: true };

function registryIncompatibility(db) {
  const columns = db.pragma('table_info(closing_payment_ids)').map(column => column.name);
  if (!columns.length) return [];
  const problems = [];
  const missing = Object.keys(registryRequiredColumns).filter(name => !columns.includes(name));
  if (missing.length) problems.push(`missing registry columns: ${missing.join(', ')}`);
  const info = db.pragma('table_info(closing_payment_ids)');
  for (const [name, nullable] of Object.entries(registryRequiredColumns)) {
    const column = info.find(entry => entry.name === name);
    if (!column || nullable) continue;
    if (column.notnull === 0 && column.pk === 0) problems.push(`registry column ${name} must be NOT NULL`);
  }
  if (!info.some(column => column.name === 'closing_id' && column.pk === 1)) problems.push('registry closing_id must be the primary key');
  const foreignKeys = db.pragma('foreign_key_list(closing_payment_ids)');
  const closingForeignKey = foreignKeys.find(key => key.table === 'monthly_closings' && key.from === 'closing_id');
  if (!closingForeignKey) problems.push('registry closing_id must reference monthly_closings(id)');
  else if (String(closingForeignKey.on_delete ?? '').toUpperCase() !== 'CASCADE') problems.push('registry closing_id foreign key must cascade on delete');
  const indexes = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'closing_payment_ids'").all();
  const uniquePayment = indexes.some(index => index.sql && /CREATE\s+UNIQUE\s+INDEX[\s\S]*\(\s*payment_id\s*\)/i.test(index.sql))
    || db.pragma('index_list(closing_payment_ids)').some(index => index.unique === 1 && db.pragma(`index_info(${index.name})`).some(column => column.name === 'payment_id'));
  if (!uniquePayment) problems.push('registry payment_id reservations must be unique');
  return problems;
}

/** Registry reservations are validated before any write: an inconsistent registry fails closed
 * instead of producing a divergent identity for the same legacy closing. */
function assertConsistentPaymentRegistry(db) {
  const problems = registryIncompatibility(db);
  if (problems.length) {
    throw Object.assign(new Error(`closing_payment_ids has an incompatible schema; refusing to migrate. Problems: ${problems.join('; ')}. No table, row or index was changed.`), {
      code: 'payment_history_inconsistent', reason: 'inconsistent_payment_registry', problems
    });
  }
  // Reservations can only be validated against an existing payment table.
  if (!problems.length && !db.pragma('table_info(closing_payments)').length) return;
  const dangling = db.prepare(`SELECT r.closing_id AS closingId FROM closing_payment_ids r
    WHERE NOT EXISTS (SELECT 1 FROM monthly_closings c WHERE c.id = r.closing_id)`).all();
  if (dangling.length) problems.push(`reservations without a closing: ${dangling.map(row => row.closingId).join(', ')}`);
  const foreign = db.prepare(`SELECT r.closing_id AS closingId, r.payment_id AS paymentId, p.closing_id AS ownerId
    FROM closing_payment_ids r JOIN closing_payments p ON p.id = r.payment_id WHERE p.closing_id <> r.closing_id`).all();
  if (foreign.length) problems.push(`reservations owned by another payment: ${foreign.map(row => `${row.closingId}->${row.paymentId}`).join(', ')}`);
  const duplicated = db.prepare(`SELECT payment_id AS paymentId, count(*) AS total FROM closing_payment_ids GROUP BY payment_id HAVING count(*) > 1`).all();
  if (duplicated.length) problems.push(`reservations shared by multiple closings: ${duplicated.map(row => row.paymentId).join(', ')}`);
  if (problems.length) {
    throw Object.assign(new Error(`closing_payment_ids is inconsistent; refusing to migrate. Problems: ${problems.join('; ')}. No payment or reservation was changed.`), {
      code: 'payment_history_inconsistent', reason: 'inconsistent_payment_registry', problems
    });
  }
}

/** True when the stored registry/reservation state for one closing cannot be trusted. */
export function hasReservationConflict(db, closingRow) {
  if (!db.pragma('table_info(closing_payment_ids)').length) return false;
  const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(closingRow.id)?.payment_id ?? null;
  if (!reserved) return false;
  const owner = db.prepare('SELECT closing_id FROM closing_payments WHERE id = ?').get(reserved)?.closing_id ?? null;
  return owner != null && owner !== closingRow.id;
}

/** Ids already taken by any payment row; collisions must never overwrite an identity. */
function takenPaymentIds(db, extra = []) {
  const taken = new Set(db.prepare('SELECT id FROM closing_payments').all().map(row => row.id));
  for (const id of extra) taken.add(id);
  return taken;
}

/**
 * Authoritative allocator for imported legacy history ids. Runs inside the caller's IMMEDIATE
 * transaction and persists every decision in `closing_payment_ids`, so migration and runtime
 * capture always agree on one identity per closing.
 *
 * - a reservation is reused when it is still free or already owned by this closing;
 * - a reservation owned by another payment (or a taken candidate id) moves to the next derived
 *   candidate, which is then persisted instead of being recomputed differently later;
 * - inconsistent reservations fail closed (assertConsistentPaymentRegistry) before any write.
 */
export function allocateLegacyPaymentId(db, closingId, createdAt = null) {
  const takenBy = id => db.prepare('SELECT closing_id FROM closing_payments WHERE id = ?').get(id)?.closing_id ?? null;
  const reservedBy = id => db.prepare('SELECT closing_id FROM closing_payment_ids WHERE payment_id = ?').get(id)?.closing_id ?? null;
  // A candidate is usable only when no payment owns it and no other closing reserved it.
  const available = id => {
    const owner = takenBy(id);
    if (owner != null && owner !== closingId) return false;
    const reserving = reservedBy(id);
    return reserving == null || reserving === closingId;
  };
  const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(closingId)?.payment_id ?? null;
  if (reserved) {
    const owner = takenBy(reserved);
    // A reservation owned by another payment is a divergent assignment: fail closed instead of
    // silently replacing it. Callers must surface the conflict and leave stored state untouched.
    if (owner != null && owner !== closingId) {
      throw Object.assign(new Error(`closing_payment_ids reservation for ${closingId} is owned by payment ${reserved} of another closing.`), {
        code: 'payment_history_inconsistent', reason: 'inconsistent_payment_registry'
      });
    }
    if (available(reserved)) return reserved;
  }
  // Walk deterministic candidates, checking both tables. A reservation that is not ours is
  // reported as a conflict by callers, so this never silently overwrites a divergent
  // assignment: the persisted reservation is only replaced inside a mutating transaction.
  let paymentId = derivedLegacyId(closingId);
  for (let attempt = 0; !available(paymentId); attempt += 1) {
    if (attempt > 50) throw Object.assign(new Error(`Could not allocate a legacy payment id for closing ${closingId}.`), { code: 'payment_history_allocation_failed', reason: 'payment_allocation_failed' });
    paymentId = derivedLegacyId(closingId, `${attempt + 1}:`);
  }
  if (reserved) db.prepare('UPDATE closing_payment_ids SET payment_id = ? WHERE closing_id = ?').run(paymentId, closingId);
  else db.prepare('INSERT INTO closing_payment_ids (closing_id, payment_id, created_at) VALUES (?, ?, ?)').run(closingId, paymentId, createdAt);
  return paymentId;
}

/** Next append position. Sequence is the only ordering source and is never derived from dates. */
export function nextPaymentSequence(db) {
  return db.prepare('SELECT COALESCE(MAX(sequence), 0) + 1 AS value FROM closing_payments').get().value;
}

/**
 * Captures the paid_* evidence of one closing into durable history. Used by migration and by
 * runtime paths (reopen, payment) so both share the persisted allocator and the same id.
 * Returns the created row id, or null when history already exists or nothing is evidence.
 */
export function captureLegacyPaymentHistory(db, closingRow) {
  if (!hasLegacyEvidence(closingRow)) return null;
  if (db.prepare('SELECT 1 FROM closing_payments WHERE closing_id = ? LIMIT 1').get(closingRow.id)) return null;
  const values = legacyPaymentValues(closingRow);
  const paymentId = allocateLegacyPaymentId(db, closingRow.id, values.createdAt);
  db.prepare(`INSERT INTO closing_payments (id, closing_id, source, amount_cents, payer_cnpj, pix_reference, paid_at, paid_by, note, invoice_number, invoice_total_cents, frozen_total_cents, sequence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(paymentId, closingRow.id, values.source, values.amountCents, values.payerCnpj,
    values.pixReference, values.paidAt, values.paidBy, values.note, values.invoiceNumber, values.invoiceTotalCents, values.frozenTotalCents,
    nextPaymentSequence(db), values.createdAt);
  return paymentId;
}

/** What history currently knows about a closing, without writing anything. */
export function paymentHistoryState(db, closingRow) {
  const rows = db.prepare('SELECT * FROM closing_payments WHERE closing_id = ? ORDER BY sequence').all(closingRow.id);
  if (rows.length) return { status: 'ok', payments: rows, pendingPaymentId: null };
  if (!hasLegacyEvidence(closingRow)) return { status: 'ok', payments: [], pendingPaymentId: null };
  if (hasReservationConflict(db, closingRow)) return { status: 'reservation_conflict', payments: [], pendingPaymentId: null, preview: null };
  // Preview resolves the exact id the allocator would persist, checking both the payment table
  // and all registry reservations, without writing anything.
  const reserved = db.prepare('SELECT payment_id FROM closing_payment_ids WHERE closing_id = ?').get(closingRow.id)?.payment_id ?? null;
  const takenBy = id => db.prepare('SELECT closing_id FROM closing_payments WHERE id = ?').get(id)?.closing_id ?? null;
  const reservedBy = id => db.prepare('SELECT closing_id FROM closing_payment_ids WHERE payment_id = ?').get(id)?.closing_id ?? null;
  const available = id => {
    const owner = takenBy(id);
    if (owner != null && owner !== closingRow.id) return false;
    const reserving = reservedBy(id);
    return reserving == null || reserving === closingRow.id;
  };
  const candidate = reserved && available(reserved) ? reserved : derivedLegacyId(closingRow.id);
  const paymentId = available(candidate) ? candidate : (() => {
    for (let attempt = 1; ; attempt += 1) {
      const next = derivedLegacyId(closingRow.id, `${attempt}:`);
      if (available(next)) return next;
      if (attempt > 50) return null;
    }
  })();
  if (!paymentId) return { status: 'reservation_conflict', payments: [], pendingPaymentId: null, preview: null };
  const preview = { id: paymentId, closingId: closingRow.id, ...legacyPaymentValues(closingRow) };
  return { status: 'pending_capture', payments: [], pendingPaymentId: paymentId, preview };
}

/**
 * Imports the paid_* evidence of closings that have no history row yet. Runs inside the
 * caller's IMMEDIATE transaction and delegates identity/order to the shared helpers, so its
 * results are exactly what runtime capture would produce.
 */
export function importLegacyPaymentHistory(db) {
  const closingColumns = db.pragma('table_xinfo(monthly_closings)').map(column => column.name);
  if (!['id', 'state'].every(name => closingColumns.includes(name))) return 0;
  const paymentColumns = db.pragma('table_info(closing_payments)').map(column => column.name);
  if (!paymentColumns.length) return 0;
  // Only fields the legacy schema stores are read; absent optional columns are skipped.
  const legacyFields = ['paid_at', 'paid_by', 'payer_cnpj', 'pix_reference', 'paid_amount_cents', 'payment_note'].filter(name => closingColumns.includes(name));
  const orderColumn = closingColumns.includes('created_at') ? 'c.created_at' : 'c.rowid';
  const candidates = db.prepare(`SELECT c.id, c.state${legacyFields.map(name => `, c.${name}`).join('')} FROM monthly_closings c WHERE
    (c.state = 'PAID'${legacyFields.map(name => ` OR c.${name} IS NOT NULL`).join('')})
    AND NOT EXISTS (SELECT 1 FROM closing_payments p WHERE p.closing_id = c.id)
    ORDER BY ${orderColumn}, c.rowid`).all().filter(hasLegacyEvidence);
  let imported = 0;
  for (const row of candidates) if (captureLegacyPaymentHistory(db, row)) imported += 1;
  return imported;
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  // busy_timeout must be active before the WAL switch and the migration transaction;
  // otherwise a concurrent opener fails immediately instead of waiting for the lock.
  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  try {
    migrate(db);
  } catch (error) {
    // Startup diagnostics: SQLITE_BUSY during open was otherwise reported without its phase.
    if (error && typeof error === 'object' && error.migrationContext == null) {
      error.migrationContext = `migrating ${path} failed (${error.code ?? 'unknown'})`;
      error.message = `${error.message} [${error.migrationContext}]`;
    }
    throw error;
  }
  return db;
}

/**
 * H52 compatibility: refresh tokens written before session ids existed carry session_id = NULL.
 * They are adopted once into a session id derived from the rotation chain itself (a child is
 * named by its parent's replaced_by), never from a timestamp, so a legacy rotated chain keeps
 * working as one session and two tokens that merely share an instant are never merged. A row
 * without a chain becomes its own session. Only rows still missing an id are written, so the
 * pass is idempotent and never rewrites a session the running build already assigned.
 */
function adoptLegacySessions(db) {
  const columns = db.pragma('table_info(refresh_tokens)').map(column => column.name);
  if (!['id', 'token_hash', 'replaced_by', 'session_id'].every(name => columns.includes(name))) return;
  if (!db.prepare('SELECT count(*) AS n FROM refresh_tokens WHERE session_id IS NULL').get().n) return;
  const rows = db.prepare('SELECT id, token_hash, replaced_by, session_id FROM refresh_tokens').all();
  const byHash = new Map(rows.map(row => [row.token_hash, row]));
  const parentOf = new Map();
  for (const row of rows) if (row.replaced_by && byHash.has(row.replaced_by)) parentOf.set(row.replaced_by, row.token_hash);
  const adoptedAt = new Date().toISOString();
  // The id is still never derived from a timestamp, and provenance is recorded here because these
  // rows are owned by this open: they were live refresh tokens before session ids existed.
  const update = db.prepare("UPDATE refresh_tokens SET session_id = ?, legacy_adopted_at = ?, legacy_origin = 'legacy', legacy_origin_at = ? WHERE id = ?");
  const visited = new Set();
  for (const row of rows) {
    if (row.session_id || visited.has(row.id)) continue;
    const chain = [], seen = new Set();
    for (let hash = row.token_hash; hash && byHash.has(hash) && !seen.has(hash); hash = parentOf.get(hash)) { seen.add(hash); chain.push(byHash.get(hash)); }
    for (let hash = row.replaced_by; hash && byHash.has(hash) && !seen.has(hash); hash = byHash.get(hash).replaced_by) { seen.add(hash); chain.push(byHash.get(hash)); }
    const sessionId = chain.find(member => member.session_id)?.session_id ?? randomUUID();
    for (const member of chain) {
      if (member.session_id) continue;
      update.run(sessionId, adoptedAt, adoptedAt, member.id);
      visited.add(member.id);
    }
  }
}

export function migrate(db) {
  // IMMEDIATE takes the write lock before the first read, and the schema version is read
  // inside that lock: a deferred transaction cannot be upgraded after a concurrent opener
  // commits in WAL mode (SQLite returns SQLITE_BUSY immediately) and a version read taken
  // outside the lock could be stale for a database another connection just initialised.
  db.transaction(() => {
    // Whether this open is already creating the provenance columns. The structure above can only
    // happen on a database an earlier build migrated: everything written under the new columns'
    // watch is classified from now on, so the unknown-provenance sweep below runs exactly once
    // (on that open) and a restart never re-widens a window it already closed.
    const classifiedNow = db.pragma('table_info(refresh_tokens)').length > 0
      && !db.pragma('table_info(refresh_tokens)').some(column => column.name === 'legacy_origin');
    const version = db.pragma('user_version', { simple: true });
    if (version < 1) {
      db.exec(schema);
      db.pragma('user_version = 1');
    }
    const userColumns = db.pragma('table_info(users)').map(column => column.name);
    if (userColumns.length && !userColumns.includes('auth_version')) db.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0');
    if (userColumns.length && !userColumns.includes('mfa_secret')) db.exec('ALTER TABLE users ADD COLUMN mfa_secret TEXT');
    if (userColumns.length && !userColumns.includes('mfa_enabled')) db.exec('ALTER TABLE users ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0');
    const tokenColumns = db.pragma('table_info(refresh_tokens)').map(column => column.name);
    if (tokenColumns.length && !tokenColumns.includes('reuse_detected_at')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN reuse_detected_at TEXT');
    if (tokenColumns.length && !tokenColumns.includes('session_started_at')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN session_started_at TEXT');
    if (tokenColumns.length) db.exec('UPDATE refresh_tokens SET session_started_at = created_at WHERE session_started_at IS NULL');
    // H52: a session has its own random identity. It is never derived from a timestamp, so two
    // logins that start in the same instant remain two sessions that can be listed and revoked
    // independently. revoked_reason separates a deliberate revocation (logout, revoked by the
    // owner) from rotation and reuse, so retrying a deliberately revoked token is refused
    // without nuking the account's other sessions.
    if (tokenColumns.length && !tokenColumns.includes('session_id')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN session_id TEXT');
    if (tokenColumns.length && !tokenColumns.includes('revoked_reason')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN revoked_reason TEXT');
    // R4-001: which credential a deliberate close was presented with. A logout that races a
    // rotation is presented with an already retired token, so only the close itself can witness
    // the race: it writes the exact presented hash on the live successor it ends. Additive and
    // nullable, so every existing row keeps its history and no stored reason is rewritten.
    if (tokenColumns.length && !tokenColumns.includes('closed_via_token_hash')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN closed_via_token_hash TEXT');
    // R1-001: the anchor and the conservative deadline of an adopted session are persisted so the
    // window survives restarts and rotations; a session created by this build has neither.
    if (tokenColumns.length && !tokenColumns.includes('legacy_adopted_at')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN legacy_adopted_at TEXT');
    if (tokenColumns.length && !tokenColumns.includes('legacy_grace_until')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN legacy_grace_until TEXT');
    // Where a session came from: `modern` sessions were created by this build, `legacy` chains
    // were adopted from token rows written before session ids existed, and `unprovenanced` chains
    // predate these two columns entirely. `legacy_origin_at` is the instant that was decided and
    // is never retaken.
    if (tokenColumns.length && !tokenColumns.includes('legacy_origin')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN legacy_origin TEXT');
    if (tokenColumns.length && !tokenColumns.includes('legacy_origin_at')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN legacy_origin_at TEXT');
    // Fase 0.2: which application a session belongs to (web | android) and the device name the
    // client declared at login. This is NOT legacy_origin: that column records the adoption
    // provenance of pre-session-id token chains, a different fact that must not be reused.
    // Additive and nullable: rows written before this build keep NULL and read as web, which
    // is what every one of them is.
    if (tokenColumns.length && !tokenColumns.includes('client_origin')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN client_origin TEXT');
    if (tokenColumns.length && !tokenColumns.includes('device_name')) db.exec('ALTER TABLE refresh_tokens ADD COLUMN device_name TEXT');
    if (tokenColumns.length) {
      db.exec('CREATE INDEX IF NOT EXISTS tokens_session ON refresh_tokens(session_id)');
      adoptLegacySessions(db);
      // R1-001/R3-001: an earlier build adopted chains with their own column instead, so those
      // rows carry a session id but no provenance. Once, on this open, everything that predates
      // the columns is written down as `unprovenanced` — possibly old, never proven modern — with
      // the exact instant it was classified. Rows created afterwards state their origin on
      // insert, so restarting cannot silently widen the window.
      if (classifiedNow) {
        db.prepare("UPDATE refresh_tokens SET legacy_origin = COALESCE(legacy_origin, 'unprovenanced'), legacy_origin_at = COALESCE(legacy_origin_at, ?) WHERE legacy_origin IS NULL").run(new Date().toISOString());
      }
    }
    db.exec(`CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
    ); CREATE INDEX IF NOT EXISTS mfa_recovery_codes_user ON mfa_recovery_codes(user_id)`);
    const recoveryColumns = db.pragma('table_info(mfa_recovery_codes)').map(column => column.name);
    if (!recoveryColumns.includes('confirmed')) db.exec('ALTER TABLE mfa_recovery_codes ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 1');
    if (!recoveryColumns.includes('batch_id')) db.exec('ALTER TABLE mfa_recovery_codes ADD COLUMN batch_id TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS rate_limits (scope TEXT NOT NULL, key_hash TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (scope, key_hash));
      CREATE INDEX IF NOT EXISTS rate_limits_expires_at ON rate_limits(expires_at)`);
    const clientColumns = db.pragma('table_info(clients)').map(column => column.name);
    if (clientColumns.length && !clientColumns.includes('deleted_at')) db.exec('ALTER TABLE clients ADD COLUMN deleted_at TEXT');
    if (clientColumns.length && !clientColumns.includes('deleted_by')) db.exec('ALTER TABLE clients ADD COLUMN deleted_by TEXT');
    if (clientColumns.length && !clientColumns.includes('cnpj')) db.exec('ALTER TABLE clients ADD COLUMN cnpj TEXT');
    // Santa Clara D2 (29/12/2026): optional contact data for the client — a free-text
    // address and a single WhatsApp number (Wilkin folded telefone/contato into it).
    // Additive and nullable: existing clients simply have neither.
    if (clientColumns.length && !clientColumns.includes('endereco')) db.exec('ALTER TABLE clients ADD COLUMN endereco TEXT');
    if (clientColumns.length && !clientColumns.includes('whatsapp')) db.exec('ALTER TABLE clients ADD COLUMN whatsapp TEXT');
    if (clientColumns.length) {
      ensureClientCnpjProtection(db);
    }
    const columns = db.pragma('table_info(contracts)').map(column => column.name);
    if (!columns.includes('deleted_at')) db.exec('ALTER TABLE contracts ADD COLUMN deleted_at TEXT');
    if (!columns.includes('deleted_by')) db.exec('ALTER TABLE contracts ADD COLUMN deleted_by TEXT');
    if (columns.length && !columns.includes('contract_type')) db.exec("ALTER TABLE contracts ADD COLUMN contract_type TEXT NOT NULL DEFAULT 'VARIABLE' CHECK (contract_type IN ('VARIABLE','FIXED_MONTHLY'))");
    if (columns.length && !columns.includes('monthly_fee_cents')) db.exec('ALTER TABLE contracts ADD COLUMN monthly_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_fee_cents >= 0)');
    if (columns.length && !columns.includes('payment_term_days')) db.exec('ALTER TABLE contracts ADD COLUMN payment_term_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_term_days >= 0)');
    const holidays = db.pragma('table_info(holidays)').map(column => column.name);
    // S9: holiday revisions must never repeat for the lifetime of the database, because a date
    // can be deleted and created again. A per-row revision would restart at the same value and a
    // writer holding the old revision would match the recreated row again (ABA). A single durable
    // counter, advanced by every accepted write, is the only source of revisions.
    db.exec('CREATE TABLE IF NOT EXISTS revision_counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL CHECK (value >= 0))');
    if (holidays.length && !holidays.includes('enabled')) db.exec('ALTER TABLE holidays ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1))');
    // Optimistic concurrency for holiday edits (S9). The revision is additive: existing rows
    // start at 0 and every accepted write advances it, so a client that read a revision can
    // prove it is still editing the value it saw. A missing revision stays unconditional for
    // legacy callers; the API never rewrites stored rows during this migration.
    if (holidays.length && !holidays.includes('version')) db.exec('ALTER TABLE holidays ADD COLUMN version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)');
    // Seed the counter from the highest stored revision (a database written by a build that still
    // numbered revisions per row, or one whose counter was restored from an older backup) and
    // never lower it on reopen: restarting from a smaller value would reissue live revisions.
    if (holidays.length && holidays.includes('version')) db.exec(`INSERT INTO revision_counter (name, value) VALUES ('holiday', (SELECT COALESCE(MAX(version), 0) FROM holidays))
      ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value)`);
    const entries = db.pragma('table_info(service_entries)').map(column => column.name);
    if (entries.length && !entries.includes('holiday_legacy')) db.exec('ALTER TABLE service_entries ADD COLUMN holiday_legacy INTEGER NOT NULL DEFAULT 1 CHECK (holiday_legacy IN (0,1))');
    if (entries.length && !entries.includes('charge_treatment')) db.exec("ALTER TABLE service_entries ADD COLUMN charge_treatment TEXT CHECK (charge_treatment IN ('INCLUDED','EXTRA'))");
    for (const field of ['lunch_minutes_explicit', 'dinner_minutes_explicit']) {
      if (entries.length && !entries.includes(field)) db.exec(`ALTER TABLE service_entries ADD COLUMN ${field} INTEGER NOT NULL DEFAULT 0 CHECK (${field} IN (0,1))`);
    }
    for (const meal of ['lunch', 'dinner']) {
      const field = `${meal}_minutes`;
      if (entries.length && !entries.includes(field)) {
        db.exec(`ALTER TABLE service_entries ADD COLUMN ${field} INTEGER CHECK (${field} BETWEEN 0 AND 1440)`);
      }
      const rates = db.pragma('table_info(rate_schedules)').map(column => column.name);
      if (['contract_id', 'date', meal].every(name => entries.includes(name)) &&
          ['contract_id', 'effective_from', 'effective_to', 'created_at', 'id', field].every(name => rates.includes(name))) {
        db.exec(`UPDATE service_entries SET ${field} = CASE WHEN ${meal} = 0 THEN 0 ELSE (
          SELECT ${field} FROM rate_schedules r WHERE r.contract_id = service_entries.contract_id
            AND r.effective_from <= service_entries.date AND (r.effective_to IS NULL OR r.effective_to >= service_entries.date)
          ORDER BY r.effective_from DESC, r.created_at DESC, r.id DESC LIMIT 1) END WHERE ${field} IS NULL`);
      }
    }
    const eventColumns = db.pragma('table_info(closing_events)').map(column => column.name);
    if (eventColumns.length && !eventColumns.includes('actor_id')) db.exec('ALTER TABLE closing_events ADD COLUMN actor_id TEXT');
    // Fase 0.2: closing events also state the application that caused them and the correlation
    // id of the request that wrote them, so a closing's history can be audited per application.
    // Additive and nullable: history written before this build keeps NULL and is never rewritten.
    if (eventColumns.length && !eventColumns.includes('client_origin')) db.exec('ALTER TABLE closing_events ADD COLUMN client_origin TEXT');
    if (eventColumns.length && !eventColumns.includes('correlation_id')) db.exec('ALTER TABLE closing_events ADD COLUMN correlation_id TEXT');
    const closingColumns = db.pragma('table_xinfo(monthly_closings)').map(column => column.name);
    // Partial legacy closing tables may lack timestamps; add them additively (nullable, so no
    // date is invented) instead of failing inserts, and never require them for history order.
    for (const field of ['created_at', 'updated_at']) {
      if (closingColumns.length && !closingColumns.includes(field)) db.exec(`ALTER TABLE monthly_closings ADD COLUMN ${field} TEXT`);
    }
    if (closingColumns.includes('state') && !closingColumns.includes('collection_status')) db.exec("ALTER TABLE monthly_closings ADD COLUMN collection_status TEXT GENERATED ALWAYS AS (CASE state WHEN 'DRAFT' THEN 'ABIERTO' WHEN 'PAID' THEN 'PAGO' ELSE 'PENDENTE' END) VIRTUAL");
    if (closingColumns.length && !closingColumns.includes('invoice_issued_at')) db.exec('ALTER TABLE monthly_closings ADD COLUMN invoice_issued_at TEXT');
    if (closingColumns.length && !closingColumns.includes('due_date')) db.exec('ALTER TABLE monthly_closings ADD COLUMN due_date TEXT');
    for (const field of ['invoice_number', 'paid_at', 'paid_by', 'payer_cnpj', 'pix_reference', 'payment_note']) {
      if (closingColumns.length && !closingColumns.includes(field)) db.exec(`ALTER TABLE monthly_closings ADD COLUMN ${field} TEXT`);
    }
    for (const field of ['invoice_total_cents', 'paid_amount_cents']) {
      if (closingColumns.length && !closingColumns.includes(field)) db.exec(`ALTER TABLE monthly_closings ADD COLUMN ${field} INTEGER CHECK (${field} >= 0)`);
    }
    // Durable payment history. Recorded payments are complete; imported legacy rows keep the
    // exact paid_* values (nulls included) with explicit provenance. The block is skipped
    // entirely for partial legacy schemas without a usable closing table, and an existing
    // incompatible payment table is refused instead of being renamed, rebuilt or re-keyed.
    if (closingColumns.includes('id') && closingColumns.includes('state')) {
      const paymentColumns = db.pragma('table_info(closing_payments)').map(column => column.name);
      // Validate before any write: an incompatible table or registry is refused untouched.
      if (paymentColumns.length) assertCompatiblePaymentHistory(db, paymentColumns);
      assertConsistentPaymentRegistry(db);
      if (!paymentColumns.length) db.exec(closingPaymentsTable);
      // Additive bookkeeping for ids assigned to imported legacy evidence. created_at mirrors
      // the stored payment timestamp and stays null when the evidence had none.
      db.exec(paymentRegistryTable);
      db.exec(manualReferenceIndex);
      db.exec(legacyClosingIndex);
      db.exec('CREATE INDEX IF NOT EXISTS closing_payments_closing ON closing_payments(closing_id, sequence)');
      db.exec(sequenceUniqueIndex);
      importLegacyPaymentHistory(db);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, rule TEXT NOT NULL, severity TEXT NOT NULL CHECK (severity IN ('warning','danger')),
      closing_id TEXT REFERENCES monthly_closings(id), contract_id TEXT REFERENCES contracts(id), client_id TEXT REFERENCES clients(id),
      month TEXT, title TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, dismissed_at TEXT, resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS notifications_open ON notifications(dismissed_at, severity);
    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY, entity TEXT, entity_id TEXT, action TEXT, actor_id TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS parts (
      id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id),
      entry_id TEXT NOT NULL REFERENCES service_entries(id), equipment_id TEXT NOT NULL REFERENCES equipments(id),
      name TEXT NOT NULL, cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0), notes TEXT,
      version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS parts_entry ON parts(entry_id);
    CREATE INDEX IF NOT EXISTS parts_equipment ON parts(equipment_id);
    CREATE TABLE IF NOT EXISTS part_photos (
      id TEXT PRIMARY KEY, part_id TEXT NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('BEFORE','AFTER')), filename TEXT NOT NULL,
      content_type TEXT NOT NULL, stored_path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760), created_at TEXT NOT NULL,
      content_hash TEXT
    );
    CREATE INDEX IF NOT EXISTS part_photos_part ON part_photos(part_id)`);
    // Fase 0.3: the per-user notification mailbox (centro de avisos). A new table beside the
    // web radar's `notifications`, which materializes global conditions that resolve when
    // they stop holding and are dismissed from the panel: the mailbox is per user, keyed
    // by a unique source_key (one delivery per user and fact) and carries its own read
    // state. Purely additive: no existing table or row is altered or rewritten.
    db.exec(`CREATE TABLE IF NOT EXISTS user_notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_key TEXT NOT NULL, kind TEXT NOT NULL, level TEXT NOT NULL CHECK (level IN ('alert','reminder','info')),
      title TEXT NOT NULL, message TEXT NOT NULL,
      closing_id TEXT REFERENCES monthly_closings(id), contract_id TEXT REFERENCES contracts(id), client_id TEXT REFERENCES clients(id),
      month TEXT, client_origin TEXT, correlation_id TEXT,
      created_at TEXT NOT NULL, read_at TEXT,
      UNIQUE (user_id, source_key)
    );
    CREATE INDEX IF NOT EXISTS user_notifications_user_unread ON user_notifications(user_id, read_at, created_at)`);
    // Fase 0.2: audit events state the application that caused them (web | android) and the
    // correlation id of the request that wrote them. Additive and nullable: events recorded
    // before this build keep NULL and are never rewritten.
    const auditColumns = db.pragma('table_info(audit_events)').map(column => column.name);
    if (auditColumns.length && !auditColumns.includes('client_origin')) db.exec('ALTER TABLE audit_events ADD COLUMN client_origin TEXT');
    if (auditColumns.length && !auditColumns.includes('correlation_id')) db.exec('ALTER TABLE audit_events ADD COLUMN correlation_id TEXT');
    // Recuperación de senha: audit rows state HOW a password was reset (the `via`:
    // app_biometria, mfa_totp or mfa_recovery). Additive and nullable: events recorded
    // before this build keep NULL and are never rewritten.
    if (auditColumns.length && !auditColumns.includes('detail')) db.exec('ALTER TABLE audit_events ADD COLUMN detail TEXT');
    // Recuperación de senha, vía A: public keys registered by the Android app (biometria)
    // and the single-use, short-lived nonces a device must sign to reset the password.
    // Only the SHA-256 hash of a nonce is stored, never the nonce itself. Purely additive.
    db.exec(`CREATE TABLE IF NOT EXISTS device_keys (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_key TEXT NOT NULL, label TEXT, created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT,
      UNIQUE (user_id, public_key)
    );
    CREATE INDEX IF NOT EXISTS device_keys_user ON device_keys(user_id);
    CREATE TABLE IF NOT EXISTS device_reset_challenges (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key_id TEXT NOT NULL REFERENCES device_keys(id) ON DELETE CASCADE,
      nonce_hash TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS device_reset_challenges_user ON device_reset_challenges(user_id, key_id)`);
    const photoColumns = db.pragma('table_info(part_photos)').map(column => column.name);
    // H18: the duplicate rule compares the image itself, so the digest travels with the photo. The
    // column is additive and nullable: photos stored before it exist with no digest, and the upload
    // check reads those stored bytes back instead of treating them as a different image.
    if (photoColumns.length && !photoColumns.includes('content_hash')) db.exec('ALTER TABLE part_photos ADD COLUMN content_hash TEXT');
    db.exec('CREATE INDEX IF NOT EXISTS part_photos_content ON part_photos(part_id, kind, content_hash)');
    const partColumns = db.pragma('table_info(parts)').map(column => column.name);
    if (partColumns.length && !partColumns.includes('version')) db.exec('ALTER TABLE parts ADD COLUMN version INTEGER NOT NULL DEFAULT 0');
    const notificationColumns = db.pragma('table_info(notifications)').map(column => column.name);
    if (notificationColumns.length && !notificationColumns.includes('resolved_at')) db.exec('ALTER TABLE notifications ADD COLUMN resolved_at TEXT');
    const equipmentColumns = db.pragma('table_info(equipments)').map(column => column.name);
    if (['id', 'client_id'].every(name => columns.includes(name)) &&
        ['id', 'contract_id'].every(name => entries.includes(name)) &&
        ['id', 'client_id'].every(name => equipmentColumns.includes(name))) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS parts_client_insert BEFORE INSERT ON parts
        WHEN NOT EXISTS (SELECT 1 FROM service_entries e JOIN contracts c ON c.id=e.contract_id JOIN equipments m ON m.id=NEW.equipment_id WHERE e.id=NEW.entry_id AND c.client_id=NEW.client_id AND m.client_id=NEW.client_id)
        BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END;
      CREATE TRIGGER IF NOT EXISTS parts_client_update BEFORE UPDATE OF client_id,entry_id,equipment_id ON parts
        WHEN NOT EXISTS (SELECT 1 FROM service_entries e JOIN contracts c ON c.id=e.contract_id JOIN equipments m ON m.id=NEW.equipment_id WHERE e.id=NEW.entry_id AND c.client_id=NEW.client_id AND m.client_id=NEW.client_id)
        BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END;
      CREATE TRIGGER IF NOT EXISTS parts_entry_contract_update BEFORE UPDATE OF contract_id ON service_entries
        WHEN EXISTS (SELECT 1 FROM parts p WHERE p.entry_id=OLD.id AND NOT EXISTS (SELECT 1 FROM contracts c WHERE c.id=NEW.contract_id AND c.client_id=p.client_id))
        BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END;
      CREATE TRIGGER IF NOT EXISTS parts_equipment_client_update BEFORE UPDATE OF client_id ON equipments
        WHEN EXISTS (SELECT 1 FROM parts p WHERE p.equipment_id=OLD.id AND p.client_id!=NEW.client_id)
        BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END;
      CREATE TRIGGER IF NOT EXISTS parts_contract_client_update BEFORE UPDATE OF client_id ON contracts
        WHEN EXISTS (SELECT 1 FROM parts p JOIN service_entries e ON e.id=p.entry_id WHERE e.contract_id=OLD.id AND p.client_id!=NEW.client_id)
        BEGIN SELECT RAISE(ABORT, 'part_client_mismatch'); END;`);
    }
    seedCuritibaHolidays(db);
  }).immediate();
}
