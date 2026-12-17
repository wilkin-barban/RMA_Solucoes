import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

// Auditoria 17/12/2026: a DRAFT PDF the panel could not certify, a preview that called itself a
// draft, and the closings list reading every contract to answer one.

test('H2/H5/H9/H10: DRAFT PDF, additive hasClosing, scoped closings, draft outside Histórico', async () => {
  const ctx = await setup();
  const req = (method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
  const ok = (response, status = 200) => { assert.equal(response.statusCode, status, response.body); return response.json(); };
  try {
    ok(await req('POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' })), 201);

    const preview = ok(await req('GET', `/api/contracts/${ctx.contractId}/months/2026-09/summary`));
    assert.equal(preview.hasClosing, false, 'no closing row, no draft to claim');
    assert.equal(preview.state, 'DRAFT', 'the compatibility state older clients read is unchanged');

    const closing = ok(await req('POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    assert.equal(closing.state, 'DRAFT');
    const drafted = ok(await req('GET', `/api/contracts/${ctx.contractId}/months/2026-09/summary`));
    assert.equal(drafted.hasClosing, true);

    const pdf = await req('GET', `/api/closings/${closing.id}/pdf`);
    assert.equal(pdf.statusCode, 200, 'a DRAFT closing has its PDF; the defect was the tab, not the document');
    assert.match(pdf.headers['content-type'], /application\/pdf/);
    assert.match(pdf.headers['content-disposition'], /inline/);
    assert.equal(pdf.rawPayload.subarray(0, 5).toString(), '%PDF-');

    // A second contract and month, so the scoped list has something to leave out.
    const other = ok(await req('POST', '/api/contracts', { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' }), 201);
    ok(await req('POST', `/api/contracts/${other.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const otherClosing = ok(await req('POST', '/api/closings', { contractId: other.id, month: '2026-10' }), 201);

    const scoped = ok(await req('GET', `/api/closings?contractId=${ctx.contractId}`));
    assert.deepEqual(scoped.map(row => row.id), [closing.id]);
    const byMonth = ok(await req('GET', '/api/closings?month=2026-10'));
    assert.deepEqual(byMonth.map(row => row.id), [otherClosing.id]);
    const both = ok(await req('GET', `/api/closings?contractId=${ctx.contractId}&month=2026-10`));
    assert.deepEqual(both, []);
    const all = ok(await req('GET', '/api/closings'));
    assert.deepEqual(all.map(row => row.month), ['2026-10', '2026-09'], 'unscoped order is unchanged');

    const history = ok(await req('GET', '/api/history'));
    assert.deepEqual(history, [], 'drafts stay outside the Histórico by design; the screen now says so');
  } finally {
    await ctx.app.close();
    ctx.db.close();
  }
});
