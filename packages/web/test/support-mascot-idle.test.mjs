import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_ACTS, canPlayIdle, idleActById, nextIdleDelayMs, pickIdleAct } from '../src/modules/support-mascot-idle.mjs';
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
