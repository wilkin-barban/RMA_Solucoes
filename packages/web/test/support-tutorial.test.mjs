import test from 'node:test';
import assert from 'node:assert/strict';
import { createTutorialGate, parseTutorialCommand, stepAfter, stepFrom, tutorialDrift, tutorialPlan, tutorialScripts } from '../src/modules/support-tutorial.mjs';
import { controlCatalog } from '../src/modules/support-controls.mjs';

test('only the exact tutorial commands start the guide', () => {
  for (const command of ['/tuto', '/AYUDA', '/ajuda', '  /tuto  ']) assert.equal(parseTutorialCommand(command), true, command);
  for (const text of ['/tutorial', '/tuto agora', 'hola', '', null, 'tuto']) assert.equal(parseTutorialCommand(text), false, String(text));
});

test('the plan keeps only reachable steps and reports what it skipped', () => {
  const steps = [{ target: 'a' }, { target: 'b' }, { target: 'c' }];
  const plan = tutorialPlan(steps, target => target === 'b' ? 'missing' : 'ready');
  assert.deepEqual(plan.available, [0, 2]);
  assert.deepEqual(plan.skipped, [{ index: 1, target: 'b', status: 'missing' }]);
  assert.deepEqual(tutorialPlan([], () => 'ready'), { available: [], skipped: [] });
});

test('step navigation respects the available steps and its edges', () => {
  const plan = { available: [0, 2, 3], skipped: [] };
  assert.equal(stepAfter(plan, 0, 1), 2);
  assert.equal(stepAfter(plan, 2, 1), 3);
  assert.equal(stepAfter(plan, 2, -1), 0);
  assert.equal(stepAfter(plan, 0, -1), null);
  assert.equal(stepAfter(plan, 3, 1), null);
  assert.equal(stepAfter({ available: [], skipped: [] }, 0, 1), null);
});

test('drift reports every scripted target that is no longer reachable', () => {
  const scripts = { entries: [{ target: 'entries-new' }, { target: 'gone' }] };
  const drift = tutorialDrift(scripts, 'entries', target => target === 'gone' ? 'missing' : 'ready');
  assert.deepEqual(drift, [{ module: 'entries', index: 1, target: 'gone', status: 'missing' }]);
  assert.deepEqual(tutorialDrift(scripts, 'entries', () => 'ready'), []);
});

test('every scripted step names a signalable registered control with operator text', () => {
  const modules = Object.keys(tutorialScripts);
  for (const module of ['overview', 'entries', 'equipment', 'parameters', 'closing', 'history', 'trash', 'account', 'support']) {
    assert.ok(tutorialScripts[module]?.length > 0, `${module} has a nonempty script`);
  }
  for (const module of modules) {
    for (const [index, step] of tutorialScripts[module].entries()) {
      const entry = controlCatalog.find(item => item.id === step.target && (item.module === module || item.module === '*'));
      assert.ok(entry, `${module}[${index}] ${step.target} is a registered control`);
      assert.equal(entry.explainOnly, undefined, `${module}[${index}] ${step.target} is signalable`);
      assert.ok(step.title?.trim() && step.body?.trim(), `${module}[${index}] carries operator text`);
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

test('a control revealed by an earlier step joins the sequence on the next advance', () => {
  assert.equal(stepFrom({ available: [0], skipped: [] }, 0, 1), null);
  assert.equal(stepFrom({ available: [0, 1], skipped: [] }, 0, 1), 1, 'the revealed save step is reachable');
  assert.equal(stepFrom({ available: [0, 2, 3], skipped: [] }, 2, -1), 0);
  assert.equal(stepFrom({ available: [2], skipped: [] }, 0, 1), 2, 'a step ahead of the current one is still reached');
  assert.equal(stepFrom({ available: [], skipped: [] }, 0, 1), null);
});
