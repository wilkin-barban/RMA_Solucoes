import { randomUUID } from 'node:crypto';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { hashPassword } from './auth.js';

const now = new Date().toISOString();
const config = loadConfig();
export function seed(db, { email, password, name = 'Operador' } = {}) {
  if (!email || !password || password.length < 8) throw new Error('SEED_EMAIL and SEED_PASSWORD (8+ chars) are required; no defaults are embedded');
  let user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) {
    user = { id: randomUUID() };
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(user.id, email, name, hashPassword(password), now);
  }
  let client = db.prepare('SELECT id FROM clients WHERE name = ?').get('Casa Croissant');
  if (!client) {
    client = { id: randomUUID() };
    db.prepare('INSERT INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(client.id, 'Casa Croissant', now);
  }
  let contract = db.prepare('SELECT id FROM contracts WHERE client_id = ?').get(client.id);
  if (!contract) {
    contract = { id: randomUUID() };
    db.prepare(`INSERT INTO contracts (id, client_id, billing_mode, included_visits, retainer_fee_cents, created_at)
      VALUES (?, ?, 'HOURLY_FROM_FIRST_VISIT', 0, 0, ?)`).run(contract.id, client.id, now);
  }
  if (!db.prepare('SELECT 1 FROM rate_schedules WHERE contract_id = ?').get(contract.id)) {
    db.prepare(`INSERT INTO rate_schedules (id, contract_id, effective_from, effective_to, normal_start, normal_end, extra_end,
      normal_rate_cents, extra_rate_cents, special_rate_cents, lunch_minutes, dinner_minutes, created_at)
      VALUES (?, ?, '2026-01-01', NULL, '08:00', '18:00', '22:00', 20000, 28600, 33000, 60, 60, ?)`).run(randomUUID(), contract.id, now);
  }
  const equipmentNames = [['Forno Ramalhos', 'flow'], ['Flowpack', 'flow'], ['Laminadora / To Go', 'flow'], ['Câmara Fria', 'fria']];
  for (const [equipmentName, category] of equipmentNames) {
    if (!db.prepare('SELECT 1 FROM equipments WHERE client_id = ? AND name = ?').get(client.id, equipmentName)) {
      db.prepare('INSERT INTO equipments (id, client_id, name, category, created_at) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), client.id, equipmentName, category, now);
    }
  }
  return { userId: user.id, clientId: client.id, contractId: contract.id };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const db = openDatabase(config.databasePath);
  try {
    const ids = seed(db, { email: config.seedEmail, password: config.seedPassword });
    console.log(JSON.stringify({ seeded: true, clientId: ids.clientId, contractId: ids.contractId }));
  } finally { db.close(); }
}
