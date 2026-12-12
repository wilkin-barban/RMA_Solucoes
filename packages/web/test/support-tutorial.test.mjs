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

test('every module script covers every catalogue control and the shared chrome', () => {
  for (const module of Object.keys(panelLabels)) {
    const script = tutorialScripts[module];
    assert.ok(script.length > 5, `${module} has a broad script`);
    const here = item => item.module === module || item.screens?.includes(module);
    const targets = new Set(script.map(step => step.target).filter(Boolean));
    for (const entry of controlCatalog.filter(item => here(item) && !item.explainOnly)) {
      assert.ok(targets.has(entry.id), `${module}: ${entry.id} is covered`);
    }
    for (const id of ['nav-' + module, 'scope-client', 'scope-contract', 'scope-month', 'global-help', 'global-notifications', 'global-logout']) {
      assert.ok(targets.has(id), `${module}: ${id} is covered`);
    }
    for (const step of script) {
      assert.ok(step.title?.trim() && step.body?.trim(), `${module}: every step carries operator text`);
      if (step.target) assert.ok(!controlCatalog.find(item => item.id === step.target)?.explainOnly, `${module}: ${step.target} is signalable`);
    }
    for (const entry of controlCatalog.filter(item => here(item) && item.explainOnly)) {
      assert.ok(script.some(step => !step.target && step.title === entry.label), `${module}: ${entry.id} stays as an explanation`);
    }
  }
});

test('the tutorial gate offers each module once per session', () => {
  const gate = createTutorialGate();
  assert.equal(gate.offer('entries'), true);
  assert.equal(gate.offer('entries'), false, 'the same module is not offered twice');
  assert.equal(gate.offer('closing'), true);
  assert.equal(gate.offer(null), false);
  assert.equal(gate.offer(''), false);
});

test('drift reports every scripted target that is no longer reachable', () => {
  const scripts = { entries: [{ target: 'entries-new' }, { target: 'gone' }, { target: null }] };
  const drift = tutorialDrift(scripts, 'entries', target => target === 'gone' ? 'missing' : 'ready');
  assert.deepEqual(drift, [{ module: 'entries', index: 1, target: 'gone', status: 'missing' }]);
  assert.deepEqual(tutorialDrift(scripts, 'entries', () => 'ready'), []);
});
