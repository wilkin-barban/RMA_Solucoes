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

export function seedCuritibaHolidays(db) {
  if (!db.pragma('table_info(holidays)').length) return;
  const insert = db.prepare('INSERT OR IGNORE INTO holidays (date, name, scope) VALUES (?, ?, ?)');
  for (const holiday of CURITIBA_HOLIDAYS) insert.run(holiday.date, holiday.name, holiday.scope);
}
