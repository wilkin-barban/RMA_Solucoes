import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { calculateEntry, resolveSchedule } from '../src/services/calculation.js';

const [file, contractId, applyFlag] = process.argv.slice(2);
if (!file || !contractId) {
  console.error('Usage: npm run import:xlsx -- <workbook.xlsx> <contract-id> [--apply]');
  process.exit(2);
}
const apply = applyFlag === '--apply';
const config = loadConfig();
const db = openDatabase(config.databasePath);
const { default: ExcelJS } = await import('exceljs');

function run(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value;
  if (value.richText) return value.richText.map(part => part.text).join('');
  if (value.text) return value.text;
  return value;
}

try {
  if (!db.prepare('SELECT 1 FROM contracts WHERE id = ?').get(contractId)) throw new Error('Contract not found');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.worksheets[0];
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row, number) => {
    const date = run(row.getCell(2).value);
    const start = run(row.getCell(3).value);
    const end = run(row.getCell(4).value);
    if (number < 7 || !(date instanceof Date) || !start || !end) return;
    const iso = date.toISOString().slice(0, 10);
    rows.push({ number, date: iso, start, end, lunch: String(run(row.getCell(7).value)).toUpperCase() === 'SIM' });
  });
  const planned = [];
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    if (db.prepare(`SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ? AND state != 'DRAFT'`).get(contractId, month)) {
      throw new Error(`Month ${month} is closed; reopen it before importing`);
    }
    resolveSchedule(db, contractId, row.date);
    const time = value => typeof value === 'string' ? value.slice(0, 5) : new Date(value).toISOString().slice(11, 16);
    planned.push({ date: row.date, start_time: time(row.start), end_time: time(row.end), lunch: row.lunch });
  }
  const preview = planned.slice(0, 5).map(row => ({ date: row.date, start: row.start_time, end: row.end_time, amountCents: calculateEntry(db, contractId, { ...row, attendance: 'BILLED', billing_mode: 'HOURLY_FROM_FIRST_VISIT', included_visits: 0, lunch: Number(row.lunch), dinner: 0, holiday: 0 }).amountCents }));
  console.log(JSON.stringify({ rows: planned.length, preview, applied: apply }, null, 2));
  if (apply) {
    const { randomUUID } = await import('node:crypto');
    const timestamp = new Date().toISOString();
    db.transaction(() => {
      for (const row of planned) {
        const clientUuid = randomUUID(), id = randomUUID();
        db.prepare(`INSERT INTO service_entries (id, client_uuid, contract_id, date, attendance, start_time, end_time, lunch, dinner, holiday, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'BILLED', ?, ?, ?, 0, 0, ?, ?)`).run(id, clientUuid, contractId, row.date, row.start_time, row.end_time, Number(row.lunch), timestamp, timestamp);
      }
    })();
  }
} finally { db.close(); }
