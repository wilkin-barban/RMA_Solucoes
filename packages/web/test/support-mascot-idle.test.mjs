import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_ACTS, IDLE_ENTER_MS, IDLE_EXIT_MS, canPlayIdle, idleActById, nextIdleDelayMs, pickIdleAct } from '../src/modules/support-mascot-idle.mjs';
import { act, baseProps, mount, waitFor, window } from './support-chat-harness.mjs';

test('idle repertoire has six maintenance acts with bounded durations', () => {
  assert.deepEqual(IDLE_ACTS.map(a => a.id), ['gauge', 'wrench', 'visor', 'yawn', 'checklist', 'valve']);
  for (const a of IDLE_ACTS) assert.ok(a.durationMs >= 3000 && a.durationMs <= 4000, a.id);
  assert.equal(idleActById('gauge').pose, 'thinking');
  assert.equal(idleActById('nope'), null);
});

test('idle delay stays within 20-40 seconds and acts never repeat back to back', () => {
  assert.equal(nextIdleDelayMs(() => 0), 20000);
  assert.ok(nextIdleDelayMs(() => 0.999999) <= 40000);
  assert.equal(nextIdleDelayMs(() => Number.NaN), 20000);
  for (const actDef of IDLE_ACTS) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) assert.notEqual(pickIdleAct(() => r, actDef.id).id, actDef.id);
  }
});

test('idle only plays in real idle state', () => {
  assert.equal(canPlayIdle({ pageVisible: true }), true);
  for (const key of ['blocked', 'open', 'tutorial', 'guiding', 'radar', 'nudge', 'dragging', 'hovered', 'focused', 'hidden', 'reducedMotion']) {
    assert.equal(canPlayIdle({ pageVisible: true, [key]: true }), false, key);
  }
  assert.equal(canPlayIdle({ pageVisible: false }), false);
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('mascot plays an idle act after the idle delay and clears it', async () => {
  const mounted = await mount(baseProps({ idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    const art = await waitFor(() => mounted.container.querySelector('[data-idle-act="gauge"]'), 'idle gauge act');
    assert.ok(art.querySelector('.support-mascot-idle-prop--gauge'));
  } finally { await mounted.unmount(); }
});

test('idle act does not fire while blocked or with reduced motion', async () => {
  const blockedMount = await mount(baseProps({ blocked: true, idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    await act(async () => { await sleep(160); });
    assert.equal(blockedMount.container.querySelector('[data-idle-act]'), null);
  } finally { await blockedMount.unmount(); }

  const original = window.matchMedia;
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  const reducedMount = await mount(baseProps({ idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    await act(async () => { await sleep(160); });
    assert.equal(reducedMount.container.querySelector('[data-idle-act]'), null);
  } finally { await reducedMount.unmount(); window.matchMedia = original; }
});

test('opening the chat cancels a pending idle act', async () => {
  const mounted = await mount(baseProps({ idleDelayMs: 250, idleRandom: () => 0 }));
  try {
    await act(async () => mounted.container.querySelector('.support-launcher').click());
    await act(async () => { await sleep(420); });
    assert.equal(mounted.container.querySelector('[data-idle-act]'), null);
  } finally { await mounted.unmount(); }
});

test('idle transitions are short fades through the neutral pose, not cuts', () => {
  assert.ok(IDLE_ENTER_MS >= 200 && IDLE_ENTER_MS <= 1000, 'enter is a brief fade');
  assert.ok(IDLE_EXIT_MS >= 200 && IDLE_EXIT_MS <= 1000, 'exit is a brief fade');
});

const pollUntil = async (find, label, timeoutMs = 8000) => {
  const start = Date.now();
  for (;;) {
    const found = find(); if (found) return found;
    if (Date.now() - start > timeoutMs) assert.fail(`${label} never appeared`);
    await sleep(15);
  }
};
const stage = container => container.querySelector('.support-mascot-art[data-idle-phase]');

test('an idle act enters, plays and leaves through its exit phase', async () => {
  // Dismiss the tutorial invitation for this session: its nudge is an active
  // state that would (correctly) send the act out early and block the next.
  window.sessionStorage.setItem('rma.support.tutorial-dismissed.chat-user', '1');
  const mounted = await mount(baseProps({ idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    await pollUntil(() => stage(mounted.container)?.dataset.idleAct === 'gauge' && stage(mounted.container)?.dataset.idlePhase === 'enter', 'enter phase');
    await pollUntil(() => stage(mounted.container)?.dataset.idlePhase === 'play', 'play phase');
    assert.equal(mounted.container.querySelectorAll('.support-mascot-idle-prop').length, 1);
    await pollUntil(() => stage(mounted.container)?.dataset.idlePhase === 'exit', 'exit phase');
    // Leaving: the act is off the stage (no data-idle-act) but still visible
    // in its exit layer, and it is the only prop on screen while it fades.
    assert.equal(stage(mounted.container).dataset.idleAct, undefined);
    assert.ok(mounted.container.querySelector('[data-idle-exit="gauge"]'));
    assert.equal(mounted.container.querySelectorAll('.support-mascot-idle-prop').length, 1);
    await pollUntil(() => !mounted.container.querySelector('[data-idle-exit]') && !stage(mounted.container), 'stage cleared');
  } finally { await mounted.unmount(); }
});

test('opening the chat sends a playing act through its exit instead of cutting it', async () => {
  const mounted = await mount(baseProps({ idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    await pollUntil(() => stage(mounted.container)?.dataset.idlePhase === 'play', 'play phase');
    await act(async () => mounted.container.querySelector('.support-launcher').click());
    assert.ok(mounted.container.querySelector('[data-idle-exit="gauge"]'), 'act leaves through the exit layer');
    assert.equal(mounted.container.querySelector('[data-idle-act]'), null);
    await pollUntil(() => !mounted.container.querySelector('[data-idle-exit]'), 'exit finished', 3000);
  } finally { await mounted.unmount(); }
});

test('two acts in a row never share the stage', async () => {
  window.sessionStorage.setItem('rma.support.tutorial-dismissed.chat-user', '1');
  const mounted = await mount(baseProps({ idleDelayMs: 20, idleRandom: () => 0 }));
  try {
    const seen = [];
    const start = Date.now();
    while (Date.now() - start < 11000 && seen.length < 2) {
      const ids = new Set();
      mounted.container.querySelectorAll('[data-idle-act],[data-idle-exit]').forEach(el => ids.add(el.dataset.idleAct || el.dataset.idleExit));
      assert.ok(ids.size <= 1, `two acts on stage at once: ${[...ids]}`);
      assert.ok(mounted.container.querySelectorAll('.support-mascot-idle-prop').length <= 1, 'two props on stage at once');
      const current = [...ids][0];
      if (current && seen[seen.length - 1] !== current) seen.push(current);
      await sleep(20);
    }
    assert.equal(seen[0], 'gauge');
    assert.equal(seen[1], 'wrench');
  } finally { await mounted.unmount(); }
});
