// Official national and Curitiba municipal holidays applicable to the RMA workspace.
// Paraná has no statutory state holiday; 19 December and 29 March are not holidays.
// Sources checked 2026-11-29: federal laws 662/1949, 6.802/1980, 9.093/1995, 10.607/2002,
// 14.759/2023, and Curitiba municipal law 3.015/1967. Carnival and other optional days are excluded.
export const CURITIBA_HOLIDAYS = Object.freeze([
  { date: '2026-11-02', name: 'Finados', scope: 'national' },
  { date: '2026-11-15', name: 'Proclamação da República', scope: 'national' },
  { date: '2026-11-20', name: 'Dia Nacional de Zumbi e da Consciência Negra', scope: 'national' },
  { date: '2026-12-25', name: 'Natal', scope: 'national' },
  { date: '2027-01-01', name: 'Confraternização Universal', scope: 'national' },
  { date: '2027-03-26', name: 'Sexta-feira Santa', scope: 'national' },
  { date: '2027-04-21', name: 'Tiradentes', scope: 'national' },
  { date: '2027-05-01', name: 'Dia do Trabalho', scope: 'national' },
  { date: '2027-05-27', name: 'Corpus Christi', scope: 'municipal' },
  { date: '2027-09-07', name: 'Independência do Brasil', scope: 'national' },
  { date: '2027-09-08', name: 'Nossa Senhora da Luz dos Pinhais', scope: 'municipal' },
  { date: '2027-10-12', name: 'Nossa Senhora Aparecida', scope: 'national' },
  { date: '2027-11-02', name: 'Finados', scope: 'national' },
  { date: '2027-11-15', name: 'Proclamação da República', scope: 'national' },
  { date: '2027-11-20', name: 'Dia Nacional de Zumbi e da Consciência Negra', scope: 'national' },
  { date: '2027-12-25', name: 'Natal', scope: 'national' }
]);

// S9: revisions are issued by the database-wide monotonic counter created by the migration (see
// `revision_counter` in db.js), never by the row or by the column default. Both seeding and
// API writes use this allocator, so a revision is unique for the lifetime of the database.
// Seeding is itself a write: a date deleted and recreated by a later open consumes a fresh
// revision instead of restarting at one a client already holds (ABA).
export const nextHolidayRevision = db => db.prepare(`INSERT INTO revision_counter (name, value) VALUES ('holiday', 1)
  ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value`).get().value;

/**
 * Inserts the official calendar on every open. Existing dates are never rewritten and never
 * consume a revision, so reopening a database with a complete calendar is not a write; a date
 * that is missing (deleted by an operator) is inserted with a revision issued by the shared
 * counter, never with the stored column default.
 */
export function seedCuritibaHolidays(db) {
  const columns = db.pragma('table_info(holidays)').map(column => column.name);
  if (!columns.length) return;
  // Revisions require both the additive column and the counter. A schema without them is a caller
  // that has not migrated yet; the historical insert then stays as it was.
  const revisioned = columns.includes('version') && db.pragma('table_info(revision_counter)').length > 0;
  const exists = db.prepare('SELECT 1 FROM holidays WHERE date = ?');
  const insert = revisioned
    ? db.prepare('INSERT OR IGNORE INTO holidays (date, name, scope, version) VALUES (?, ?, ?, ?)')
    : db.prepare('INSERT OR IGNORE INTO holidays (date, name, scope) VALUES (?, ?, ?)');
  for (const holiday of CURITIBA_HOLIDAYS) {
    if (exists.get(holiday.date)) continue;
    // OR IGNORE stays as a guard so a concurrent insert can never fail the open or overwrite a row.
    if (revisioned) insert.run(holiday.date, holiday.name, holiday.scope, nextHolidayRevision(db));
    else insert.run(holiday.date, holiday.name, holiday.scope);
  }
}
