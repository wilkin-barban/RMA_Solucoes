import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { seedCuritibaHolidays } from './holidays.js';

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
CREATE TABLE rate_limits (scope TEXT NOT NULL, key_hash TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (scope, key_hash));
CREATE INDEX rate_limits_expires_at ON rate_limits(expires_at);
CREATE INDEX mfa_recovery_codes_user ON mfa_recovery_codes(user_id);
CREATE TABLE refresh_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, revoked_at TEXT,
  replaced_by TEXT, reuse_detected_at TEXT, session_started_at TEXT, created_at TEXT NOT NULL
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
  scope TEXT NOT NULL CHECK (scope IN ('national','state','municipal'))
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
`;

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

export function migrate(db) {
  const version = db.pragma('user_version', { simple: true });
  db.transaction(() => {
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
    const columns = db.pragma('table_info(contracts)').map(column => column.name);
    if (!columns.includes('deleted_at')) db.exec('ALTER TABLE contracts ADD COLUMN deleted_at TEXT');
    if (!columns.includes('deleted_by')) db.exec('ALTER TABLE contracts ADD COLUMN deleted_by TEXT');
    if (columns.length && !columns.includes('contract_type')) db.exec("ALTER TABLE contracts ADD COLUMN contract_type TEXT NOT NULL DEFAULT 'VARIABLE' CHECK (contract_type IN ('VARIABLE','FIXED_MONTHLY'))");
    if (columns.length && !columns.includes('monthly_fee_cents')) db.exec('ALTER TABLE contracts ADD COLUMN monthly_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (monthly_fee_cents >= 0)');
    if (columns.length && !columns.includes('payment_term_days')) db.exec('ALTER TABLE contracts ADD COLUMN payment_term_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_term_days >= 0)');
    const holidays = db.pragma('table_info(holidays)').map(column => column.name);
    if (holidays.length && !holidays.includes('enabled')) db.exec('ALTER TABLE holidays ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1))');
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
    const closingColumns = db.pragma('table_xinfo(monthly_closings)').map(column => column.name);
    if (closingColumns.includes('state') && !closingColumns.includes('collection_status')) db.exec("ALTER TABLE monthly_closings ADD COLUMN collection_status TEXT GENERATED ALWAYS AS (CASE state WHEN 'DRAFT' THEN 'ABIERTO' WHEN 'PAID' THEN 'PAGO' ELSE 'PENDENTE' END) VIRTUAL");
    if (closingColumns.length && !closingColumns.includes('invoice_issued_at')) db.exec('ALTER TABLE monthly_closings ADD COLUMN invoice_issued_at TEXT');
    if (closingColumns.length && !closingColumns.includes('due_date')) db.exec('ALTER TABLE monthly_closings ADD COLUMN due_date TEXT');
    for (const field of ['invoice_number', 'paid_at', 'paid_by', 'payer_cnpj', 'pix_reference', 'payment_note']) {
      if (closingColumns.length && !closingColumns.includes(field)) db.exec(`ALTER TABLE monthly_closings ADD COLUMN ${field} TEXT`);
    }
    for (const field of ['invoice_total_cents', 'paid_amount_cents']) {
      if (closingColumns.length && !closingColumns.includes(field)) db.exec(`ALTER TABLE monthly_closings ADD COLUMN ${field} INTEGER CHECK (${field} >= 0)`);
    }
    db.exec(`CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY, entity TEXT, entity_id TEXT, action TEXT, actor_id TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS parts (
      id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES clients(id),
      entry_id TEXT NOT NULL REFERENCES service_entries(id), equipment_id TEXT NOT NULL REFERENCES equipments(id),
      name TEXT NOT NULL, cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0), notes TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS parts_entry ON parts(entry_id);
    CREATE INDEX IF NOT EXISTS parts_equipment ON parts(equipment_id);
    CREATE TABLE IF NOT EXISTS part_photos (
      id TEXT PRIMARY KEY, part_id TEXT NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('BEFORE','AFTER')), filename TEXT NOT NULL,
      content_type TEXT NOT NULL, stored_path TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760), created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS part_photos_part ON part_photos(part_id)`);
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
  })();
}
