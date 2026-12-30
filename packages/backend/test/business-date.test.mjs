import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.mjs';
import { businessDate } from '../src/services/business-date.js';
import { collectNotifications } from '../src/services/notifications.js';
import { syncNotificationInbox } from '../src/services/notification-inbox.js';

test('business dates follow America/Sao_Paulo at day and month boundaries', () => {
  assert.equal(businessDate(new Date('2027-01-01T01:30:00.000Z')), '2026-12-31');
  assert.equal(businessDate(new Date('2027-01-01T02:59:59.000Z')), '2026-12-31');
  assert.equal(businessDate(new Date('2027-01-01T03:00:00.000Z')), '2027-01-01');
});

test('the radar and mailbox evaluate the previous month on the Sao Paulo date', async () => {
  const ctx = await setup();
  try {
    // 22:30 on 31/12/2026 in Sao Paulo is already 01:30 on 01/01/2027 in UTC.
    const lateDecemberInUtc = new Date('2027-01-01T01:30:00.000Z');
    const items = collectNotifications(ctx.db, businessDate(lateDecemberInUtc));
    assert.equal(items.some(item => item.rule === 'missing_closing' && item.month === '2026-12'), false,
      'December is still running and is never flagged as missing');
    assert.equal(items.some(item => item.rule === 'missing_closing' && item.month === '2026-11'), true,
      'November is the previous closed month in the business timezone');

    syncNotificationInbox(ctx.db, lateDecemberInUtc);
    const rows = ctx.db.prepare("SELECT month FROM user_notifications WHERE kind = 'missing_closing'").all();
    assert.equal(rows.some(row => row.month === '2026-12'), false);
    assert.equal(rows.some(row => row.month === '2026-11'), true);
  } finally { await ctx.app.close(); }
});
