import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';

// Auditoria Android 30/12/2026, H2: the month's fee (a fixed contract's
// mensalidade, a retainer's abono) is money of the month only when a
// vigência covers some day of it. Before this fix, summarizeMonth added
// the fee unconditionally: December showed «Total do mês R$ 1.500,00 ·
// 0 visitas» for a contract whose vigência had ended in October, and the
// Dashboard summed the phantom fee.

const ratePayload = extra => ({
  normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
  normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000,
  lunchMinutes: 60, dinnerMinutes: 60, effectiveTo: null, ...extra,
});

async function createContract(app, headers, clientId, payload) {
  const contract = await app.inject({ method: 'POST', url: '/api/contracts', headers, payload: { clientId, ...payload } });
  assert.equal(contract.statusCode, 201);
  return contract.json().id;
}

async function addRate(app, headers, contractId, payload) {
  const rate = await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload });
  assert.equal(rate.statusCode, 201);
  return rate.json().id;
}

async function summary(app, headers, contractId, month) {
  const response = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/${month}/summary`, headers });
  assert.equal(response.statusCode, 200);
  return response.json();
}

test('a fixed contract bills no fee for a month its vigência does not cover', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const id = await createContract(app, headers, clientId, {
      billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000, paymentTermDays: 30,
    });
    await addRate(app, headers, id, ratePayload({ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }));

    // A covered month carries the fee even with no visits.
    const covered = await summary(app, headers, id, '2026-09');
    assert.equal(covered.totals.amountCents, 150000);
    assert.equal(covered.breakdown.fixedFeeCents, 150000);

    // The audit's case: the vigência ended in October; December is not
    // the contract's money — no fee in the total, none in the breakdown.
    const after = await summary(app, headers, id, '2026-12');
    assert.equal(after.totals.amountCents, 0);
    assert.equal(after.breakdown.fixedFeeCents, 0);
  } finally { await app.close(); }
});

test('a fixed contract bills no fee before its first vigência starts', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const id = await createContract(app, headers, clientId, {
      billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 180000, paymentTermDays: 30,
    });
    await addRate(app, headers, id, ratePayload({ effectiveFrom: '2026-12-01' }));

    const before = await summary(app, headers, id, '2026-10');
    assert.equal(before.totals.amountCents, 0);
    assert.equal(before.breakdown.fixedFeeCents, 0);

    const first = await summary(app, headers, id, '2026-12');
    assert.equal(first.totals.amountCents, 180000);
    assert.equal(first.breakdown.fixedFeeCents, 180000);
  } finally { await app.close(); }
});

test('a vigência covering part of a month carries the whole fee (no prorating)', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const id = await createContract(app, headers, clientId, {
      billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000, paymentTermDays: 30,
    });
    await addRate(app, headers, id, ratePayload({ effectiveFrom: '2026-11-15', effectiveTo: '2026-11-20' }));

    const partial = await summary(app, headers, id, '2026-11');
    assert.equal(partial.totals.amountCents, 150000);
    assert.equal(partial.breakdown.fixedFeeCents, 150000);
  } finally { await app.close(); }
});

test('a retainer bills no abono for a month its vigência does not cover', async () => {
  const { app, headers, clientId } = await setup();
  try {
    const id = await createContract(app, headers, clientId, {
      billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 4, retainerFeeCents: 80000, contractType: 'VARIABLE',
    });
    await addRate(app, headers, id, ratePayload({ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }));

    const covered = await summary(app, headers, id, '2026-09');
    assert.equal(covered.totals.amountCents, 80000);
    assert.equal(covered.breakdown.retainerFeeCents, 80000);

    const after = await summary(app, headers, id, '2026-12');
    assert.equal(after.totals.amountCents, 0);
    assert.equal(after.breakdown.retainerFeeCents, 0);
  } finally { await app.close(); }
});
