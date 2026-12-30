import test from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setup, entryPayload } from './helpers.mjs';

const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.json(); };

async function fixture() {
  const ctx = await setup();
  const entry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', equipmentIds: [ctx.equipmentId] })), 201);
  return { ctx, entry };
}

test('a part requires an existing entry, a machine of the same client and no closed month', async () => {
  const { ctx, entry } = await fixture();
  try {
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: '00000000-0000-4000-8000-000000000000', equipmentId: ctx.equipmentId, name: 'Peça', costCents: 1000 })).json().error, 'entry_required');
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: '00000000-0000-4000-8000-000000000000', name: 'Peça', costCents: 1000 })).json().error, 'equipment_client_mismatch');
    const otherClient = ok(await req(ctx, 'POST', '/api/clients', { name: 'Outro', cnpj: '11444777000161' }), 201);
    const otherEquipment = ok(await req(ctx, 'POST', '/api/equipments', { clientId: otherClient.id, name: 'Máquina alheia', category: 'flow' }), 201);
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: otherEquipment.id, name: 'Peça', costCents: 1000 })).json().error, 'equipment_client_mismatch');

    // A valid part carries the entry's client, never a client sent by the caller.
    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça válida', costCents: 2500, notes: 'Garantia' }), 201);
    assert.equal(part.clientId, ctx.clientId);
    assert.equal(part.costCents, 2500);
    assert.equal(part.photos, 0);

    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça tardia', costCents: 1000 })).json().error, 'closing_closed');
    assert.equal((await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Peça editada', costCents: 3000 })).json().error, 'closing_closed');
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}`)).json().error, 'closing_closed');
    const stored = ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`));
    assert.deepEqual(stored.map(p => p.name), ['Peça válida'], 'rejected writes changed nothing');
  } finally { await ctx.app.close(); }
});

test('a part requires the equipment to be linked to its entry', async () => {
  const { ctx, entry } = await fixture();
  try {
    const unlinked = ok(await req(ctx, 'POST', '/api/equipments', { clientId: ctx.clientId, name: 'Máquina sem vínculo', category: 'flow' }), 201);
    const rejected = await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: unlinked.id, name: 'Peça solta', costCents: 1000 });
    assert.equal(rejected.statusCode, 400, rejected.body);
    assert.equal(rejected.json().error, 'equipment_not_linked');
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM parts WHERE entry_id = ?').get(entry.id).n, 0, 'the unlinked part was not stored');

    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça vinculada', costCents: 1000 }), 201);
    const moved = await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: unlinked.id, name: 'Peça móvel', costCents: 2000 });
    assert.equal(moved.statusCode, 400, moved.body);
    assert.equal(moved.json().error, 'equipment_not_linked');
    const stored = ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`));
    assert.deepEqual(stored.map(item => [item.name, item.equipmentId, item.costCents]), [['Peça vinculada', ctx.equipmentId, 1000]]);
  } finally { await ctx.app.close(); }
});

test('parts list by entry, machine history and audited events', async () => {
  const { ctx, entry } = await fixture();
  try {
    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Resistência', costCents: 4500 }), 201);
    ok(await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Resistência nova', costCents: 5000, notes: 'Trocada' }));
    const listed = ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`));
    assert.deepEqual(listed.map(p => [p.name, p.costCents, p.notes]), [['Resistência nova', 5000, 'Trocada']]);
    const history = ok(await req(ctx, 'GET', `/api/equipments/${ctx.equipmentId}/parts`));
    assert.equal(history.length, 1);
    assert.equal(history[0].entryDate, '2026-09-02');
    assert.equal(history[0].contractId, ctx.contractId);
    const actions = ctx.db.prepare("SELECT action FROM audit_events WHERE entity = 'part' AND entity_id = ? ORDER BY rowid").all(part.id).map(row => row.action);
    assert.deepEqual(actions, ['part.created', 'part.updated']);
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}`)).statusCode, 204);
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`)), []);
    assert.deepEqual(ctx.db.prepare("SELECT action FROM audit_events WHERE entity = 'part' AND entity_id = ? ORDER BY rowid").all(part.id).map(row => row.action), ['part.created', 'part.updated', 'part.deleted']);
  } finally { await ctx.app.close(); }
});

test('parts routes require a session and validate identifiers', async () => {
  const { ctx, entry } = await fixture();
  try {
    assert.equal((await ctx.app.inject({ method: 'GET', url: '/api/parts?entryId=' + entry.id })).statusCode, 401);
    assert.equal((await req(ctx, 'GET', '/api/parts?entryId=nope')).statusCode, 400);
    assert.equal((await req(ctx, 'GET', '/api/equipments/00000000-0000-4000-8000-000000000000/parts')).statusCode, 404);
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: '  ', costCents: 1 })).statusCode, 400);
    assert.equal((await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça', costCents: -1 })).statusCode, 400);
  } finally { await ctx.app.close(); }
});

test('the update response reports the real photo count', async () => {
  const { ctx, entry } = await fixture();
  try {
    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça com foto', costCents: 1000 }), 201);
    const timestamp = new Date().toISOString();
    for (const kind of ['BEFORE', 'AFTER']) {
      ctx.db.prepare('INSERT INTO part_photos (id, part_id, kind, filename, content_type, stored_path, size_bytes, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(randomUUID(), part.id, kind, `${kind.toLowerCase()}.jpg`, 'image/jpeg', `/tmp/${kind}.jpg`, 10, timestamp);
    }
    const updated = ok(await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Peça com duas fotos', costCents: 1200 }));
    assert.equal(updated.photos, 2, 'the update response keeps the photo count');
  } finally { await ctx.app.close(); }
});

test('a failing audit insert rolls the part mutation back', async () => {
  const { ctx, entry } = await fixture();
  try {
    ctx.db.exec('DROP TABLE audit_events');
    const failed = await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça sem trilha', costCents: 1000 });
    assert.ok(failed.statusCode >= 500, `audit failure must fail the operation, got ${failed.statusCode}`);
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`)), [], 'no part is committed without its audit event');
  } finally { await ctx.app.close(); }
});

test('a stale part version is rejected and leaves the stored part unchanged', async () => {
  const { ctx, entry } = await fixture();
  try {
    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Resistência', costCents: 4500 }), 201);
    assert.equal(part.version, 0, 'a new part starts at version 0');
    const updated = ok(await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Resistência nova', costCents: 5000, version: 0 }));
    assert.equal(updated.version, 1, 'a successful update bumps the version');
    const stale = await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Sobrescrita perdida', costCents: 9000, version: 0 });
    assert.equal(stale.statusCode, 409, stale.body);
    assert.equal(stale.json().error, 'part_version_conflict');
    const listed = ok(await req(ctx, 'GET', `/api/parts?entryId=${entry.id}`));
    assert.equal(listed[0].name, 'Resistência nova', 'the losing write changed nothing');
    assert.equal(listed[0].costCents, 5000);
    assert.equal(listed[0].version, 1, 'the version only advances on committed updates');
    // Omitting the version keeps the previous contract for callers that cannot send one.
    const unversioned = ok(await req(ctx, 'PUT', `/api/parts/${part.id}`, { equipmentId: ctx.equipmentId, name: 'Sem versão', costCents: 5000 }));
    assert.equal(unversioned.version, 2);
  } finally { await ctx.app.close(); }
});

test('the equipment history carries the photos of each part so the panel can show them', async () => {
  const { ctx, entry } = await fixture();
  try {
    const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Correia', costCents: 3000 }), 201);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    for (const [kind, name] of [['BEFORE', 'antes.png'], ['AFTER', 'depois.png']]) {
      const form = new FormData();
      form.append('kind', kind);
      form.append('file', new Blob([png], { type: 'image/png' }), name);
      const uploaded = await ctx.app.inject({ method: 'POST', url: `/api/parts/${part.id}/photos`, headers: ctx.headers, payload: form });
      assert.equal(uploaded.statusCode, 201, uploaded.body);
    }
    const history = ok(await req(ctx, 'GET', `/api/equipments/${ctx.equipmentId}/parts`));
    assert.equal(history.length, 1);
    assert.equal(history[0].photos.length, 2, 'both photos travel with the part');
    assert.deepEqual(history[0].photos.map(photo => photo.kind).sort(), ['AFTER', 'BEFORE']);
    assert.ok(history[0].photos.every(photo => typeof photo.id === 'string' && photo.id.length > 0));
  } finally { await ctx.app.close(); }
});
