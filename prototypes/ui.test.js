const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = __dirname;
const listeners = {};
const controls = { date: '2026-09-02', start: '13:00', end: '18:35', status: 'cobrado', normal: '200', extra: '286', especial: '330' };
const form = { addEventListener: (name, fn) => { listeners[name] = fn; } };
const result = { textContent: '' };
const history = { textContent: '' };
const saveVersion = { addEventListener(name, fn) { listeners.save = fn; } };
const printButton = { addEventListener: (name, fn) => { listeners.print = fn; } };
let printed = false;
const context = { Intl, Number, Date, Error, console, window: { RMACalc: require('./app-calc.js'), print: () => { printed = true; } }, FormData: class { get(name) { return controls[name]; } has(name) { return !!controls[name]; } }, document: { querySelector(selector) { return { '#calculator': form, '#result': result, '#rate-history': history, '#save-version': saveVersion }[selector]; }, querySelectorAll() { return [printButton]; } } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), context);
assert.match(result.textContent, /Normais 05h00.*Extras 00h35.*1\.166,83/);
controls.status = 'ausencia'; listeners.input(); assert.match(result.textContent, /Normais 00h00.*0,00/);
controls.status = 'sem-cobranca'; listeners.change(); assert.match(result.textContent, /Normais 05h00.*0,00/);
controls.status = 'cobrado'; controls.effective = '2026-10-01'; controls.normal = '210'; controls.extra = '300'; controls.especial = '340'; listeners.save(); assert.match(history.textContent, /01\/10\/2026/); assert.match(result.textContent, /1\.166,83/); controls.date = '2026-10-02'; listeners.change(); assert.match(result.textContent, /1\.225,00/);
listeners.print(); assert.equal(printed, true);
console.log('app UI: initialization, input, status and print handler passed');

// Public prototype markup must expose the four documented September visits.
for (let i = 1; i <= 4; i++) {
  const html = fs.readFileSync(path.join(root, `app-${i}.html`), 'utf8');
  for (const text of ['02/09/2026', '10/09/2026', '15/09/2026', '17/09/2026', '1.166,83', '1.000,00', '1.800,00', '1.562,67']) assert.ok(html.includes(text), `app-${i}: ${text}`);
  for (const id of ['calculator', 'result', 'rate-history', 'save-version']) assert.ok(html.includes(`id="${id}"`), `app-${i}: ${id}`);
}
const ledger = fs.readFileSync(path.join(root, 'app-1.html'), 'utf8');
assert.match(ledger, /id="visit-filter"/);
assert.match(ledger, /<table[^>]*id="visit-table"/);
assert.match(fs.readFileSync(path.join(root, 'app-2.html'), 'utf8'), /class="timeline"/);
assert.match(fs.readFileSync(path.join(root, 'app-3.html'), 'utf8'), /Medição Mensal/);
assert.match(fs.readFileSync(path.join(root, 'app-4.html'), 'utf8'), /id="client-selector"/);
console.log('app layouts: four visits, required IDs and distinct flows passed');

// Exercise filtering through the actual input event and table rows.
const filterEvents = {};
const search = { value: '', addEventListener(name, fn) { filterEvents[name] = fn; } };
const rows = [{ textContent: 'Flow Pack', hidden: false }, { textContent: 'Câmara fria', hidden: false }];
const count = { textContent: '' };
vm.runInNewContext(fs.readFileSync(path.join(root, 'app-filter.js'), 'utf8'), { document: { querySelector(s) { return s === '#visit-filter' ? search : count; }, querySelectorAll() { return rows; } } });
search.value = 'CAMARA'; filterEvents.input(); assert.equal(rows[0].hidden, true); assert.equal(rows[1].hidden, false); assert.match(count.textContent, /1 lançamento/);
search.value = ''; filterEvents.input(); assert.ok(rows.every(row => !row.hidden)); assert.match(count.textContent, /2 lançamentos/);
console.log('app ledger filter: accent-insensitive search and reset passed');
