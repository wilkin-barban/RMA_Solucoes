import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';
import { rmSync } from 'node:fs';

test('attachments accept validated images, reject spoofed types and delete stored files', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const boundary = '----rma-test-boundary';
    const upload = (filename, contentType, bytes) => app.inject({
      method: 'POST', url: `/api/entries/${entry.json().id}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`), Buffer.from(bytes), Buffer.from(`\r\n--${boundary}--\r\n`)])
    });
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const created = await upload('../../escape.png', 'image/png', png);
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().filename.includes('..'), false);
    const fetched = await app.inject({ method: 'GET', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers });
    assert.equal(fetched.statusCode, 200);
    assert.equal((await upload('photo.png', 'image/png', [0xff, 0xd8, 0xff])).statusCode, 415);
    assert.equal((await upload('note.txt', 'text/plain', [0x41])).statusCode, 415);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers })).statusCode, 404);
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});

test('attachments freeze with their month: a sent closing blocks uploads and deletes but not reads', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const boundary = '----rma-test-boundary';
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const upload = entryId => app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`), Buffer.from(png), Buffer.from(`\r\n--${boundary}--\r\n`)])
    });
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const created = await upload(entryId);
    assert.equal(created.statusCode, 201);
    const attachmentId = created.json().id;

    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 201);
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');

    const blockedUpload = await upload(entryId);
    assert.equal(blockedUpload.statusCode, 409);
    assert.equal(blockedUpload.json().error, 'closing_closed');
    const blockedDelete = await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers });
    assert.equal(blockedDelete.statusCode, 409);
    assert.equal(blockedDelete.json().error, 'closing_closed');
    // Reading the evidence of a closed month keeps working: the freeze blocks mutation, not reads.
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers })).statusCode, 200);

    // The guard is scoped to the frozen month: an entry in an open month still takes attachments.
    const openEntry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-10-05' }) });
    assert.equal((await upload(openEntry.json().id)).statusCode, 201);

    // An audited reopen unfreezes the month and the pending delete goes through.
    const reopened = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/reopen`, headers, payload: { reason: 'Ajuste solicitado pelo cliente' } });
    assert.equal(reopened.json().state, 'DRAFT');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers })).statusCode, 204);
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});
