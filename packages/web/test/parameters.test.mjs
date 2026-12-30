import test from 'node:test';
import assert from 'node:assert/strict';
import { api, parameterError, validateRate, reconcileScope, createLatestRequest, createScopeRefresh, createLifetimeGuard, completeScopeMutation, createRateCache } from '../src/api.js';

test('later reload wins even if an earlier request resolves or fails afterwards', async () => {
  const latest = createLatestRequest();
  let resolveOld, rejectOld, resolveNew;
  const old = new Promise((resolve, reject) => { resolveOld = resolve; rejectOld = reject; });
  const fresh = new Promise(resolve => { resolveNew = resolve; });
  const seen = [];
  const first = latest(old, value => seen.push(value), () => seen.push('old error'));
  const second = latest(fresh, value => seen.push(value), () => seen.push('new error'));
  resolveNew('contract B'); await second;
  resolveOld('contract A'); await first;
  assert.deepEqual(seen, ['contract B']);
  const failing = latest(new Promise((resolve, reject) => { rejectOld = reject; }), () => {}, () => seen.push('old error'));
  const last = latest(Promise.resolve('contract C'), value => seen.push(value), () => {});
  await last; rejectOld(new Error('late')); await failing;
  assert.deepEqual(seen, ['contract B', 'contract C']);
  let finish;
  const pending = latest(new Promise(resolve => { finish = resolve; }), value => seen.push(value), () => {});
  latest.invalidate(); finish('unmounted'); await pending;
  assert.deepEqual(seen, ['contract B', 'contract C']);
});

test('failed scope refresh signals failure instead of leaving stale scope silently', async () => {
  const events = [];
  const refresh = createScopeRefresh(async () => { throw new Error('offline'); }, () => events.push('clear and show error'));
  assert.equal(await refresh(), false);
  assert.deepEqual(events, ['clear and show error']);
  const success = createScopeRefresh(async () => events.push('loaded'), () => events.push('failed'));
  assert.equal(await success(), true);
  assert.deepEqual(events, ['clear and show error', 'loaded']);
});

test('scope refresh ignores out-of-order success, failure and unmounted results', async () => {
  const pending = [];
  const seen = [];
  const refresh = createScopeRefresh(() => new Promise((resolve, reject) => pending.push({ resolve, reject })), () => seen.push('failed'), value => seen.push(value));
  const old = refresh();
  const fresh = refresh();
  pending[1].resolve('new'); await fresh;
  pending[0].resolve('old'); await old;
  assert.deepEqual(seen, ['new']);
  const obsolete = refresh();
  const current = refresh();
  pending[3].resolve('latest'); await current;
  pending[2].reject(new Error('late failure')); await obsolete;
  assert.deepEqual(seen, ['new', 'latest']);
  const unmounted = refresh();
  refresh.invalidate();
  pending[4].resolve('after unmount'); await unmounted;
  assert.deepEqual(seen, ['new', 'latest']);
  const unmountedFailure = refresh();
  refresh.invalidate();
  pending[5].reject(new Error('after unmount')); await unmountedFailure;
  assert.deepEqual(seen, ['new', 'latest']);
  const staleSuccess = refresh();
  const failedCurrent = refresh();
  pending[7].reject(new Error('current failure')); await failedCurrent;
  pending[6].resolve('stale success'); await staleSuccess;
  assert.deepEqual(seen, ['new', 'latest', 'failed']);
});

test('a refresh retained by an unmounted session cannot start or commit work', async () => {
  let resolve;
  let calls = 0;
  const seen = [];
  const refresh = createScopeRefresh(() => { calls++; return new Promise(done => { resolve = done; }); }, () => seen.push('error'), value => seen.push(value));
  const pending = refresh();
  refresh.deactivate();
  assert.equal(await refresh(), false);
  assert.equal(calls, 1);
  resolve('old session'); await pending;
  assert.deepEqual(seen, []);
  refresh.activate();
  const resumed = refresh();
  resolve('active session'); await resumed;
  assert.deepEqual(seen, ['active session']);
});

test('delayed mutation refreshes the same session after unmount but not a different session', async () => {
  const guard = createLifetimeGuard();
  const calls = [];
  const refresh = createScopeRefresh(async () => { calls.push('refresh'); }, () => {}, () => {});
  let complete;
  const mutation = new Promise(resolve => { complete = resolve; }).then(() => completeScopeMutation(guard, () => calls.push('local reload'), refresh));
  guard.deactivate();
  complete(); await mutation;
  assert.deepEqual(calls, ['refresh']);

  const oldSessionMutation = new Promise(resolve => { complete = resolve; }).then(() => completeScopeMutation(guard, () => calls.push('local reload'), refresh));
  refresh.deactivate();
  complete(); await oldSessionMutation;
  assert.deepEqual(calls, ['refresh']);

  guard.activate();
  const activeRefresh = createScopeRefresh(async () => calls.push('active refresh'), () => {});
  await completeScopeMutation(guard, () => calls.push('local reload'), activeRefresh);
  assert.deepEqual(calls, ['refresh', 'local reload', 'active refresh']);
  guard.deactivate();
  const failedRefresh = createScopeRefresh(async () => { throw new Error('offline'); }, () => calls.push('scope warning'));
  await completeScopeMutation(guard, () => calls.push('local reload'), failedRefresh);
  assert.deepEqual(calls, ['refresh', 'local reload', 'active refresh', 'scope warning']);
});

test('client edits and deletes use the authenticated resource endpoints', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => { calls.push({ url, ...options }); return new Response(null, { status: 204 }); };
  try {
    await api.updateClient('client-1', 'Novo nome');
    await api.deleteClient('client-1');
    assert.equal(calls[0].url, '/api/clients/client-1');
    assert.equal(calls[0].method, 'PUT');
    assert.deepEqual(JSON.parse(calls[0].body), { name: 'Novo nome' });
    assert.equal(calls[1].method, 'DELETE');
  } finally { globalThis.fetch = original; }
});

test('known conflicts explain the action in Portuguese', () => {
  for (const [code, expected] of [
    ['client_has_contracts', /contratos/i], ['client_has_equipments', /equipamentos/i],
    ['duplicate_effective_from', /vigência.*data/i], ['closed_month_immutable', /mês.*fechado/i],
    ['last_rate_schedule', /única vigência/i], ['invalid_request', /inválid/i]
  ]) assert.match(parameterError(new Error(code)), expected);
  assert.match(parameterError(new Error('unknown_code')), /não foi possível/i);
});

test('contract and rate mutations and holiday delete use expected endpoints', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => { calls.push({ url, ...options }); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); };
  try {
    await api.updateContract('contract-1', { billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 });
    assert.equal(calls[0].url, '/api/contracts/contract-1');
    assert.equal(calls[0].method, 'PUT');
    assert.deepEqual(JSON.parse(calls[0].body), { billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 });

    await api.updateRate('contract-1', 'rate-1', { effectiveFrom: '2026-10-01', normalRateCents: 20000 });
    assert.equal(calls[1].url, '/api/contracts/contract-1/rates/rate-1');
    assert.equal(calls[1].method, 'PUT');

    await api.deleteRate('contract-1', 'rate-1');
    assert.equal(calls[2].url, '/api/contracts/contract-1/rates/rate-1');
    assert.equal(calls[2].method, 'DELETE');

    await api.deleteHoliday('2026-12-25');
    assert.equal(calls[3].url, '/api/holidays/2026-12-25');
    assert.equal(calls[3].method, 'DELETE');
  } finally { globalThis.fetch = original; }
});

test('rates require a real date, ordered bands and finite nonnegative values', () => {
  const valid = { effectiveFrom: '2026-09-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normal: '200', extra: '286', special: '330' };
  assert.equal(validateRate(valid), '');
  for (const change of [{ effectiveFrom: '' }, { effectiveFrom: '2026-02-30' }, { normalEnd: '08:00' }, { extraEnd: '17:00' }, { normal: '' }, { extra: '-1' }, { special: 'Infinity' }]) {
    assert.notEqual(validateRate({ ...valid, ...change }), '', JSON.stringify(change));
  }
});

test('scope keeps a valid selection and replaces deleted or mismatched selections', () => {
  const clients = [{ id: 'a' }, { id: 'b' }];
  const contracts = [{ id: 'ca', clientId: 'a' }, { id: 'cb', clientId: 'b' }];
  assert.deepEqual(reconcileScope(clients, contracts, 'b', 'cb'), { clientId: 'b', contractId: 'cb' });
  assert.deepEqual(reconcileScope(clients, contracts, 'b', 'ca'), { clientId: 'b', contractId: 'cb' });
  assert.deepEqual(reconcileScope(clients.slice(0, 1), contracts, 'b', 'cb'), { clientId: 'a', contractId: 'ca' });
  assert.deepEqual(reconcileScope([], contracts, 'a', 'ca'), { clientId: '', contractId: '' });
  assert.deepEqual(reconcileScope(clients, [], 'b', 'ca'), { clientId: 'b', contractId: '' });
});

test('rate form exposes end date and meal minutes', async () => {
  const { blankRate, rateDraft, newRatePayload, ratePayload } = await import('../src/modules/parameters/forms.js');
  const blank = blankRate();
  assert.equal(blank.effectiveTo, '');
  assert.equal(blank.lunchMinutes, '60');
  assert.equal(blank.dinnerMinutes, '60');
  const payload = newRatePayload({ ...blank, effectiveTo: '2026-12-31', lunchMinutes: '45', dinnerMinutes: '30' });
  assert.equal(payload.effectiveTo, '2026-12-31');
  assert.equal(payload.lunchMinutes, 45);
  assert.equal(payload.dinnerMinutes, 30);
  const edited = ratePayload({ ...rateDraft({ id: 'r1', effectiveFrom: '2026-01-01', effectiveTo: '2026-06-30', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), effectiveTo: '' }, null);
  assert.equal(edited.effectiveTo, null);
});

// R3-H06: the contract money fields are typed money too, so they read the pt-BR comma and yield
// integer cents instead of a float built from a dot-decimal string.
test('contract money fields read the Brazilian comma into integer cents', async () => {
  const { blankContract, contractDraft, contractPayload } = await import('../src/modules/parameters/forms.js');
  assert.equal(blankContract().retainer, '0,00');
  assert.equal(blankContract({ contractType: 'FIXED_MONTHLY' }).monthlyFee, '0,00');
  const retainer = contractPayload({ ...blankContract({ mode: 'RETAINER_WITH_INCLUDED_VISITS' }), includedVisits: '2', retainer: '1.234,56' });
  assert.equal(retainer.retainerFeeCents, 123456, 'the grouped pt-BR amount is read as reais and cents');
  const fixed = contractPayload({ ...blankContract({ contractType: 'FIXED_MONTHLY' }), monthlyFee: '1.200,00' });
  assert.equal(fixed.monthlyFeeCents, 120000);
  // Regression: a new fixed contract seeded from a retainer reference contract must not
  // carry the hidden retainer mode the backend rejects for fixed terms.
  const seededFixed = contractPayload({ ...blankContract({ mode: 'RETAINER_WITH_INCLUDED_VISITS', contractType: 'VARIABLE' }), contractType: 'FIXED_MONTHLY', monthlyFee: '3.285,00' });
  assert.equal(seededFixed.billingMode, 'HOURLY_FROM_FIRST_VISIT');
  assert.equal(seededFixed.includedVisits, 0);
  assert.equal(seededFixed.retainerFeeCents, 0);
  assert.equal(seededFixed.monthlyFeeCents, 328500);
  assert.equal(contractDraft({ retainerFeeCents: 150000 }).retainer, '1.500,00', 'a stored fee is shown as a pt-BR amount');
  assert.equal(contractDraft({ monthlyFeeCents: 50000 }).monthlyFee, '500,00');
  const unreadable = contractPayload({ ...blankContract({ contractType: 'FIXED_MONTHLY' }), monthlyFee: '1,2,3' });
  assert.equal(Number.isNaN(unreadable.monthlyFeeCents), true, 'an unreadable amount is never stored as a number');
});


test('scope rate cache reuses unchanged contracts and refreshes only the invalidated one', async () => {
  const calls = [];
  let failNext = false;
  const cache = createRateCache(async id => {
    calls.push(id);
    if (failNext) { failNext = false; throw new Error('offline'); }
    return [{ id: `${id}-rate` }];
  });
  const contracts = [{ id: 'c1' }, { id: 'c2' }];

  const first = await cache.load(contracts);
  assert.deepEqual(calls, ['c1', 'c2']);
  assert.deepEqual(first.map(contract => contract.rates.map(rate => rate.id)), [['c1-rate'], ['c2-rate']]);

  await cache.load(contracts);
  assert.deepEqual(calls, ['c1', 'c2'], 'an unchanged refresh makes no rate calls');

  const added = await cache.load([...contracts, { id: 'c3' }]);
  assert.deepEqual(calls, ['c1', 'c2', 'c3'], 'only the new contract fetches rates');
  assert.deepEqual(added.map(contract => contract.rates.map(rate => rate.id)), [['c1-rate'], ['c2-rate'], ['c3-rate']]);

  cache.invalidate('c2');
  const refreshed = await cache.load([...contracts, { id: 'c3' }]);
  assert.deepEqual(calls, ['c1', 'c2', 'c3', 'c2'], 'only the contract written again is fetched');
  assert.deepEqual(refreshed.map(contract => contract.rates.map(rate => rate.id)), [['c1-rate'], ['c2-rate'], ['c3-rate']]);

  failNext = true;
  cache.invalidate('c1');
  const failed = await cache.load(contracts);
  assert.deepEqual(calls, ['c1', 'c2', 'c3', 'c2', 'c1']);
  assert.equal('rates' in failed[0], false, 'a failed rate label never breaks the scope load');
  assert.deepEqual(failed[1].rates.map(rate => rate.id), ['c2-rate']);
  await cache.load(contracts);
  assert.deepEqual(calls, ['c1', 'c2', 'c3', 'c2', 'c1', 'c1'], 'a failure is not cached and is retried next time');
});
