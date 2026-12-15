import test from 'node:test';
import assert from 'node:assert/strict';
import { createCandidateStore, createProviderBuckets, deepSeek, masterKeyState } from '../src/services/support.js';

test('R8-OBS-02: the candidate is actively evicted at its TTL, replacement survives the old timer', () => {
  const timers = [];
  const store = createCandidateStore({
    ttlMs: 300_000,
    setTimer: (fn, ms) => { const timer = { fn, ms, cleared: false, unref() {} }; timers.push(timer); return timer; },
    clearTimer: timer => { timer.cleared = true; }
  });
  const first = { key: 'first' }, second = { key: 'second' };
  store.set('sid', first);
  assert.equal(timers[0].ms, 300_000, 'five minutes');
  store.set('sid', second);
  assert.equal(timers[0].cleared, true, 'replacing cancels the old eviction');
  timers[0].fn();
  assert.equal(store.get('sid'), second, 'a stale timer never evicts the replacement');
  timers[1].fn();
  assert.equal(store.get('sid'), undefined, 'abandoned candidate is deleted, not just refused');
  assert.equal(store.size, 0);
  store.set('a', first); store.set('b', second);
  store.clear();
  assert.equal(store.size, 0);
  assert.ok(timers.slice(-2).every(timer => timer.cleared), 'clear cancels pending evictions');
});

test('R8-H07: chat and configuration buckets do not starve each other', () => {
  let now = 1_000_000;
  const buckets = createProviderBuckets(
    { chat: { limit: 2, concurrency: 1 }, config: { limit: 1, concurrency: 1 } }, () => now);
  const releaseChat = buckets.tryAcquire('chat');
  assert.ok(releaseChat);
  assert.equal(buckets.tryAcquire('chat'), null, 'chat concurrency is capped');
  const releaseConfig = buckets.tryAcquire('config');
  assert.ok(releaseConfig, 'configuration still runs while chat is saturated');
  releaseChat(); releaseConfig();
  assert.ok(buckets.tryAcquire('chat'));
  assert.equal(buckets.tryAcquire('chat'), null, 'chat minute budget is its own');
  assert.equal(buckets.tryAcquire('config'), null, 'config minute budget is its own');
  now += 60_000;
  assert.ok(buckets.tryAcquire('config'), 'budgets reset after the minute');
});

test('R8-OBS-16: master key state distinguishes absent from malformed', () => {
  assert.equal(masterKeyState(''), 'absent');
  assert.equal(masterKeyState(undefined), 'absent');
  assert.equal(masterKeyState(Buffer.alloc(32, 9).toString('base64')), 'configured');
  assert.equal(masterKeyState('not-a-32-byte-base64-key'), 'malformed');
  assert.equal(masterKeyState(Buffer.alloc(16, 9).toString('base64')), 'malformed');
});

test('R8-H07: provider usage is kept only as bounded counters, faults keep their status', async () => {
  const ok = deepSeek(async () => Response.json({
    choices: [{ message: { content: '{"kind":"status"}' } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
  }));
  assert.deepEqual(await ok.chat('sk-synthetic', 'model', []),
    { answer: '{"kind":"status"}', usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } });
  const noUsage = deepSeek(async () => Response.json({ choices: [{ message: { content: 'OK' } }] }));
  assert.deepEqual(await noUsage.chat('sk-synthetic', 'model', []), { answer: 'OK' }, 'usage is never invented');
  const dirty = deepSeek(async () => Response.json({
    choices: [{ message: { content: 'OK' } }],
    usage: { prompt_tokens: -1, completion_tokens: 'many', total_tokens: 999_999_999 }
  }));
  assert.deepEqual((await dirty.chat('sk-synthetic', 'model', [])).usage,
    { promptTokens: null, completionTokens: null, totalTokens: 10_000_000 });
  for (const [status, error] of [[401, 'provider_auth'], [402, 'provider_balance'], [429, 'provider_limit']]) {
    const failing = deepSeek(async () => new Response(null, { status }));
    assert.deepEqual(await failing.chat('sk-synthetic', 'model', []), { error, providerStatus: status });
  }
});
