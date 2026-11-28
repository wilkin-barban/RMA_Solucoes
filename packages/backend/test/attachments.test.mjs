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
