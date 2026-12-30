import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window, document: window.document, HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement, Event: window.Event, Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0), IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const bundle = await build({ entryPoints: ['packages/web/src/modules/parameters/HolidaysPanel.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const HolidaysPanel = module.exports.default;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const normalize = text => text.replace(/\s+/g, ' ').trim();

test('Feriados (globais) hides its explanation behind the same Descrição toggle', async () => {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => {
      root.render(React.createElement(HolidaysPanel, {
        holidays: [], holiday: { date: '', name: '', scope: 'national' }, onChange() {}, onCreate() {},
        onDelete() {}, onToggle() {}, editingHoliday: null, savingHoliday: false, creatingHoliday: false,
        pendingHolidays: [], verificationNeeded: false, verifying: false, onStartEdit() {},
        onChangeEdit() {}, onSaveEdit() {}, onCancelEdit() {}, onRetryVerification() {}
      }));
      await tick();
    });
    const details = host.querySelector('details.card-description');
    assert.ok(details, 'the holiday explanation is a disclosure');
    assert.equal(details.open, false, 'the explanation starts hidden to save space');
    const summary = details.querySelector('summary');
    assert.equal(summary.textContent.trim(), 'Descrição');
    assert.equal(summary.getAttribute('data-support-target'), 'parameters-holidays-description');
    const text = normalize(details.textContent);
    assert.ok(text.includes('Os feriados são globais e se aplicam a todos os contratos e clientes. Qualquer atendimento realizado em uma data de feriado ativo tem suas horas classificadas como especiais (tarifa especial), independentemente do dia da semana ou do horário do chamado.'), text);
    assert.ok(text.includes('Feriados desativados continuam no cadastro, mas deixam de classificar novas horas como especiais. O nome e a abrangência de um feriado podem ser editados; a data não pode ser alterada, para preservar o histórico já lançado e os meses enviados para conferência.'), text);
    await act(async () => { summary.click(); await tick(); });
    assert.equal(details.open, true, 'clicking Descrição reveals the explanation');
  } finally {
    await act(async () => root.unmount()); host.remove();
  }
});
