import test from 'node:test';
import assert from 'node:assert/strict';
import { createTutorialGate, parseTutorialCommand, stepAfter, tutorialDrift, tutorialScripts } from '../src/modules/support-tutorial.mjs';
import { controlCatalog, panelLabels } from '../src/modules/support-controls.mjs';

test('only the exact tutorial commands start the guide', () => {
  for (const command of ['/tuto', '/AYUDA', '/ajuda', '  /tuto  ']) assert.equal(parseTutorialCommand(command), true, command);
  for (const text of ['/tutorial', '/tuto agora', 'hola', '', null, 'tuto']) assert.equal(parseTutorialCommand(text), false, String(text));
});

test('step navigation respects the sequence edges', () => {
  assert.equal(stepAfter(0, 1, 3), 1);
  assert.equal(stepAfter(2, 1, 3), null);
  assert.equal(stepAfter(1, -1, 3), 0);
  assert.equal(stepAfter(0, -1, 3), null);
  assert.equal(stepAfter(0, 1, 1), null);
});

test('R8-H04: scripts are curated, ordered, summarised and only mention controls the screen has', () => {
  const scopeModules = new Set(['overview', 'entries', 'equipment', 'closing']);
  for (const module of Object.keys(panelLabels)) {
    const script = tutorialScripts[module];
    assert.ok(script.length >= 7 && script.length <= 14, `${module}: summarised (${script.length} steps)`);
    const targets = script.map(step => step.target).filter(Boolean);
    for (const id of ['scope-client', 'scope-contract', 'scope-month']) {
      assert.equal(targets.includes(id), scopeModules.has(module), `${module}: scope step ${id} only where the scope bar renders`);
    }
    assert.equal(targets.includes('global-help'), module !== 'trash', `${module}: Ajuda step only where the button exists`);
    assert.ok(!targets.some(id => id.startsWith('support-command-')), `${module}: no chat command-menu steps`);
    assert.ok(targets.includes('nav-' + module) && targets.includes('global-notifications') && targets.includes('global-logout'));
    for (const step of script) {
      assert.ok(step.title?.trim() && step.body?.trim(), `${module}: every step carries operator text`);
      if (step.target) assert.ok(!controlCatalog.find(item => item.id === step.target)?.explainOnly, `${module}: ${step.target} is signalable`);
    }
    const last = script.at(-1);
    assert.equal(last.target, null);
    assert.match(last.title, /concluído/i, `${module}: final conclusion step (R8-OBS-08)`);
  }
  assert.ok(tutorialScripts.support.length <= 12, 'Suporte tutorial much shorter than 35');
  assert.equal(tutorialScripts.support[0].target, 'support-guide-pdf', 'Suporte starts with the guide, no jump to prompt save');
});

test('R9-H05: the tutorial gate offers once per session, not once per module', () => {
  const gate = createTutorialGate();
  assert.equal(gate.offer('entries'), true);
  assert.equal(gate.offer('entries'), false, 'the same module is not offered twice');
  assert.equal(gate.offer('closing'), false, 'no second popover in another module');
  assert.equal(gate.offer(null), false);
  assert.equal(gate.offer(''), false);
});

test('R8-H05: Agora não is remembered across modules and remounts (per operator/session)', () => {
  const entries = new Map();
  const storage = { getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, v) };
  const gate = createTutorialGate({ storage, key: 'rma.support.tutorial-dismissed.op-1' });
  assert.equal(gate.offer('entries'), true);
  gate.dismiss();
  assert.equal(gate.offer('closing'), false, 'dismissal covers other modules');
  const remounted = createTutorialGate({ storage, key: 'rma.support.tutorial-dismissed.op-1' });
  assert.equal(remounted.dismissed(), true);
  assert.equal(remounted.offer('overview'), false, 'persisted for the session');
  const otherOperator = createTutorialGate({ storage, key: 'rma.support.tutorial-dismissed.op-2' });
  assert.equal(otherOperator.offer('overview'), true, 'per operator');
});

test('drift reports every scripted target that is no longer reachable', () => {
  const scripts = { entries: [{ target: 'entries-new' }, { target: 'gone' }, { target: null }] };
  const drift = tutorialDrift(scripts, 'entries', target => target === 'gone' ? 'missing' : 'ready');
  assert.deepEqual(drift, [{ module: 'entries', index: 1, target: 'gone', status: 'missing' }]);
  assert.deepEqual(tutorialDrift(scripts, 'entries', () => 'ready'), []);
});

test('conditional explain steps point when the control exists, sensitive ones never do',()=>{
  const closing=Object.fromEntries(tutorialScripts.closing.map(s=>[s.title,s]));
  assert.equal(closing['Marcar como faturado'].target,'closing-bill');
  assert.equal(closing['Registrar pagamento'].target,null,'sensitive payment step stays spoken');
  const support=Object.fromEntries(tutorialScripts.support.map(s=>[s.title,s]));
  assert.equal(support['Iniciar configuração'].target,'support-config');
  assert.equal(support['Salvar instruções'].target,'support-prompt-save');
  const history=tutorialScripts.history[0];
  assert.equal(history.target,'history-filters');
  const trash=tutorialScripts.trash.find(s=>s.explain);
  assert.equal(trash.target,null,'destructive purge stays spoken');
});
