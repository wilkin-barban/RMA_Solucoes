import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema, clientSchema, contractSchema, equipmentSchema, holidaySchema, monthlyClosingSchema, serviceEntrySchema, effectiveRateScheduleSchema, materialSchema, attachmentSchema } from '../dist/index.js';

const root = new URL('../', import.meta.url);

test('shared attendance and billing schemas accept only supported modes', () => {
  for (const value of ['BILLED', 'UNBILLED_SERVICE', 'ABSENCE']) assert.equal(attendanceTypeSchema.parse(value), value);
  for (const value of ['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']) assert.equal(billingModeSchema.parse(value), value);
  assert.equal(attendanceTypeSchema.safeParse('UNKNOWN').success, false);
  assert.equal(billingModeSchema.safeParse('UNKNOWN').success, false);
});

test('business DTOs validate identifiers, dates, modes and closing states', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(clientSchema.parse({ id, name: 'Example' }).id, id);
  assert.equal(clientSchema.safeParse({ id, name:'Example', cnpj:'11222333000181' }).success, true);
  assert.equal(clientSchema.safeParse({ id, name:'Legacy', cnpj:null }).success, true);
  assert.equal(equipmentSchema.parse({ id, clientId: id, name: 'Equipment' }).clientId, id);
  assert.equal(contractSchema.parse({ id, clientId: id, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 0, retainerFeeCents: 0 }).id, id);
  assert.equal(holidaySchema.parse({ date: '2026-09-07', name: 'Holiday' }).date, '2026-09-07');
  assert.equal(holidaySchema.safeParse({ date: '2026-09-07', name: 'Holiday', scope: 'national', enabled: false }).success, true);
  assert.equal(monthlyClosingSchema.parse({ id, contractId: id, month: '2026-09', state: 'DRAFT' }).state, 'DRAFT');
  const entry = { id, clientUuid: id, contractId: id, date: '2026-09-02', attendance: 'BILLED', equipmentIds: [id], start: '13:00', end: '18:35' };
  assert.equal(serviceEntrySchema.parse(entry).clientUuid, id);
  assert.equal(serviceEntrySchema.safeParse({ ...entry, lunch: true, lunchMinutes: 0 }).success, false);
  assert.equal(serviceEntrySchema.safeParse({ ...entry, dinner: true, dinnerMinutes: 0 }).success, false);
  assert.equal(serviceEntrySchema.parse({ ...entry, holiday: true, materials: [{ description: 'Part', quantity: 1 }], attachments: [{ id, filename: 'photo.jpg', contentType: 'image/jpeg' }] }).materials.length, 1);
  for (const [schema, value] of [[clientSchema, { id: 'invalid', name: 'Example' }], [holidaySchema, { date: '2026-02-30', name: 'Holiday' }], [monthlyClosingSchema, { id, contractId: id, month: '2026-09', state: 'UNKNOWN' }], [contractSchema, { id, clientId: id, billingMode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: 1, retainerFeeCents: 0 }], [serviceEntrySchema, { ...entry, start: undefined }]]) assert.equal(schema.safeParse(value).success, false);
  assert.equal(serviceEntrySchema.safeParse({ id, clientUuid: id, contractId: id, date: '2026-09-02', attendance: 'ABSENCE', equipmentIds: [] }).success, true);
  const rateSchedule = { normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 };
  const effective = { id, contractId: id, effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31', parameters: rateSchedule };
  assert.equal(effectiveRateScheduleSchema.safeParse(effective).success, true);
  assert.equal(effectiveRateScheduleSchema.safeParse({ ...effective, effectiveTo: '2025-12-31' }).success, false);
  assert.equal(materialSchema.safeParse({ description: 'Part', quantity: 1, unitPriceCents: 100 }).success, true);
  assert.equal(attachmentSchema.safeParse({ id, filename: 'photo.jpg', contentType: 'image/jpeg' }).success, true);
  for (const filename of ['../photo.jpg', '..', 'a\\\\b.jpg']) assert.equal(attachmentSchema.safeParse({ id, filename, contentType: 'image/jpeg' }).success, false);
});

test('client names have the same whitespace rules in Zod and OpenAPI', async () => {
  const document = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url), 'utf8'));
  const schema = document.components.schemas.Client.properties.name;
  assert.equal(typeof schema.pattern, 'string');
  const id = '11111111-1111-4111-8111-111111111111';
  for (const name of ['', ' ', '  Name  ', 'Name', 'x'.repeat(201), '𐐀'.repeat(101), '𐐀'.repeat(201)]) {
    const length = [...name].length;
    const jsonSchemaAccepts = length >= schema.minLength && length <= schema.maxLength && new RegExp(schema.pattern).test(name);
    assert.equal(clientSchema.safeParse({ id, name }).success, jsonSchemaAccepts, `name=${JSON.stringify(name)}`);
  }
});

test('health DTO and generated OpenAPI describe the same status contract', async () => {
  assert.deepEqual(healthResponseSchema.parse({ status: 'ok' }), { status: 'ok' });
  assert.equal(healthResponseSchema.safeParse({ status: 'broken' }).success, false);
  const document = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url), 'utf8'));
  assert.equal(document.openapi, '3.1.0');
  assert.ok(document.paths['/api/health'].get.responses['200']);
  for (const name of ['RateSchedule', 'VisitCalculation', 'VisitResult', 'ClosingTerms', 'Client', 'Contract', 'Equipment', 'Holiday', 'MonthlyClosing', 'ServiceEntry', 'EffectiveRateSchedule', 'Material', 'Attachment']) assert.ok(document.components.schemas[name], `missing ${name}`);
  assert.match(document.components.schemas.RateSchedule.description, /normalStart < normalEnd < extraEnd/);
  assert.match(document.components.schemas.VisitResult.description, /normalMinutes \+ extraMinutes \+ specialMinutes == totalMinutes/);
  const termsBranches = document.components.schemas.ClosingTerms.oneOf ?? document.components.schemas.ClosingTerms.anyOf;
  assert.ok(termsBranches.some(branch => branch.properties.billingMode.const === 'HOURLY_FROM_FIRST_VISIT' && branch.properties.retainerFeeCents.const === 0));
  const contractBranches = document.components.schemas.Contract.oneOf ?? document.components.schemas.Contract.anyOf;
  assert.ok(contractBranches.some(branch => branch.properties.billingMode.const === 'HOURLY_FROM_FIRST_VISIT' && branch.properties.includedVisits.const === 0 && branch.properties.retainerFeeCents.const === 0));
  const entryBranches = document.components.schemas.ServiceEntry.oneOf ?? document.components.schemas.ServiceEntry.anyOf;
  for (const attendance of ['BILLED', 'UNBILLED_SERVICE']) assert.ok(entryBranches.some(branch => branch.properties.attendance.const === attendance && branch.required.includes('start') && branch.required.includes('end')));
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/openapi.mjs', '--check'], { cwd: root, stdio: 'pipe' }));
});

test('the refresh and logout contract describes the per-credential deliberate close, not a per-session exemption', async () => {
  const document = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url), 'utf8'));
  const refresh = document.paths['/api/auth/refresh'].post;
  const logout = document.paths['/api/auth/logout'].post;
  assert.match(refresh.description, /raced the logout presented with that same token/);
  assert.match(refresh.description, /per credential, never per session/, 'the exemption is scoped to one credential');
  assert.match(refresh.description, /older ancestor of the chain/, 'an ancestor close never gains an exemption');
  assert.match(refresh.description, /still read as reuse/, 'other rotated credentials keep the genuine reuse response');
  assert.match(refresh.description, /revokes every session of the account/, 'reuse still reaches the whole account');
  assert.match(logout.description, /exact presented refresh token is persisted as the attribution of this close/);
  assert.match(logout.description, /no other rotated token of the session/, 'the session alone is not the proof');
  assert.match(logout.description, /always success so logout stays idempotent/);
  // Both routes answer the same observable refusal the contract has always named.
  assert.match(refresh.responses['401'].description, /invalid_refresh_token/);
  assert.deepEqual(Object.keys(document.paths['/api/auth/logout'].post.responses), ['200'], 'logout never gains a new failure answer');
});

test('AuthTokens branches enforce property types, patterns and the referenced AuthUser', async () => {
  const document = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url), 'utf8'));
  const schema = document.components.schemas.AuthTokens;
  const branches = schema.oneOf;
  assert.equal(schema.anyOf, undefined, 'AuthTokens must not use a non-exclusive union');
  assert.ok(Array.isArray(branches), 'AuthTokens must describe exclusive branches');
  assert.equal(branches.length, 2);

  const resolve = value => {
    let resolved = value;
    while (resolved?.$ref) resolved = resolved.$ref.replace(/^#\//, '').split('/').reduce((node, key) => node?.[key], document);
    return resolved;
  };
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const dateTime = z.string().datetime({ offset: true });
  const matches = (rawSchema, value) => {
    const branch = resolve(rawSchema);
    if (!branch) return false;
    if ('const' in branch && value !== branch.const) return false;
    if (branch.type === 'string') {
      if (typeof value !== 'string') return false;
      if (branch.pattern && !new RegExp(branch.pattern).test(value)) return false;
      if (branch.format === 'email' && !email.test(value)) return false;
      if (branch.format === 'date-time' && !dateTime.safeParse(value).success) return false;
      if (branch.minLength !== undefined && value.length < branch.minLength) return false;
      if (branch.maxLength !== undefined && value.length > branch.maxLength) return false;
      return true;
    }
    if (branch.type === 'boolean') return typeof value === 'boolean';
    if (branch.type === 'integer') return Number.isInteger(value);
    if (branch.type === 'number') return typeof value === 'number' && Number.isFinite(value);
    if (branch.type === 'object' || branch.properties) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
      if ((branch.required ?? []).some(key => !(key in value))) return false;
      const properties = branch.properties ?? {};
      if (branch.additionalProperties === false && Object.keys(value).some(key => !(key in properties))) return false;
      return Object.entries(properties).every(([key, property]) => !(key in value) || matches(property, value[key]));
    }
    return true;
  };
  const branchCount = value => branches.filter(branch => matches(branch, value)).length;

  const sessionBranch = branches.find(branch => (branch.required ?? []).includes('accessToken'));
  const challengeBranch = branches.find(branch => (branch.required ?? []).includes('mfaToken'));
  assert.ok(sessionBranch, 'the session branch is identified by accessToken');
  assert.ok(challengeBranch, 'the challenge branch is identified by mfaToken');
  assert.equal(sessionBranch.type, 'object');
  assert.equal(sessionBranch.additionalProperties, false, 'a session answer carries no challenge fields');
  assert.deepEqual([...sessionBranch.required].sort(), ['accessToken', 'refreshToken', 'sessionExpiresAt', 'user']);
  assert.equal(sessionBranch.properties.accessToken.type, 'string');
  assert.equal(sessionBranch.properties.refreshToken.type, 'string');
  assert.equal(sessionBranch.properties.refreshToken.pattern, '^[0-9a-f]{64}$');
  assert.equal(sessionBranch.properties.sessionExpiresAt.type, 'string');
  assert.equal(sessionBranch.properties.sessionExpiresAt.format, 'date-time');
  assert.equal(sessionBranch.properties.user.$ref, '#/components/schemas/AuthUser');
  assert.equal(sessionBranch.properties.mfaRequired, undefined);
  assert.equal(sessionBranch.properties.mfaToken, undefined);
  assert.equal(challengeBranch.type, 'object');
  assert.equal(challengeBranch.additionalProperties, false);
  assert.deepEqual([...challengeBranch.required].sort(), ['mfaRequired', 'mfaToken']);
  assert.equal(challengeBranch.properties.mfaRequired.const, true);
  assert.equal(challengeBranch.properties.mfaToken.type, 'string');
  assert.equal(challengeBranch.properties.accessToken, undefined);
  assert.equal(challengeBranch.properties.refreshToken, undefined);

  const authUser = document.components.schemas.AuthUser;
  assert.deepEqual([...(authUser.required ?? [])].sort(), ['email', 'id', 'mfaEnabled', 'name']);
  for (const key of ['id', 'name', 'email']) assert.equal(authUser.properties[key].type, 'string');
  assert.equal(authUser.properties.email.format, 'email');
  assert.equal(authUser.properties.mfaEnabled.type, 'boolean');

  const session = {
    accessToken: 'bearer-token',
    refreshToken: 'a'.repeat(64),
    user: { id: 'user-1', name: 'Operator', email: 'operator@example.com', mfaEnabled: false },
    sessionExpiresAt: '2026-11-14T20:00:00.000Z'
  };
  const challenge = { mfaRequired: true, mfaToken: 'short-lived-challenge' };
  assert.equal(branchCount(session), 1, 'a token pair matches exactly one branch');
  assert.equal(branchCount(challenge), 1, 'an MFA challenge matches exactly one branch');
  assert.equal(branchCount({ ...session, ...challenge }), 0, 'a response is never both');
  for (const key of ['accessToken', 'refreshToken', 'user', 'sessionExpiresAt']) {
    const { [key]: removed, ...partial } = session;
    assert.equal(branchCount(partial), 0, `the session branch requires ${key}`);
  }
  assert.equal(branchCount({ ...session, accessToken: 42 }), 0, 'accessToken must be a string');
  assert.equal(branchCount({ ...session, refreshToken: 'A'.repeat(64) }), 0, 'the refresh token must match the lowercase hex pattern');
  assert.equal(branchCount({ ...session, refreshToken: 'a'.repeat(63) }), 0, 'the refresh token must be 64 characters');
  assert.equal(branchCount({ ...session, sessionExpiresAt: '2026-11-14' }), 0, 'the session cap must be a date-time');
  assert.equal(branchCount({ ...session, sessionExpiresAt: '2026-02-30T20:00:00Z' }), 0, 'the session cap cannot use an impossible calendar date');
  for (const user of [
    { ...session.user, email: 'operator' },
    { ...session.user, mfaEnabled: undefined },
    { ...session.user, id: 42 }
  ]) assert.equal(branchCount({ ...session, user }), 0, 'the referenced AuthUser constraints apply');
  assert.equal(branchCount({ ...challenge, mfaRequired: false }), 0, 'a challenge always requires mfaRequired true');
  assert.equal(branchCount({ ...challenge, mfaToken: 42 }), 0, 'the challenge token must be a string');
  const { mfaToken: omitted, ...challengeWithoutToken } = challenge;
  assert.equal(branchCount(challengeWithoutToken), 0, 'the challenge branch requires the mfaToken');
  assert.equal(branchCount({ ...challenge, accessToken: 'bearer-token' }), 0, 'a challenge never carries a token pair');
});

test('workspace OpenAPI generation rebuilds changed source', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-openapi-generate-'));
  const workspace = join(directory, 'packages', 'contracts');
  try {
    await mkdir(workspace, { recursive: true });
    for (const path of ['src', 'dist', 'scripts']) await cp(new URL(`../${path}`, import.meta.url), join(workspace, path), { recursive: true });
    for (const path of ['package.json', 'tsconfig.json', 'openapi.json']) await copyFile(new URL(`../${path}`, import.meta.url), join(workspace, path));
    await cp(new URL('../../../tsconfig.base.json', import.meta.url), join(directory, 'tsconfig.base.json'));
    await symlink(fileURLToPath(new URL('../../../node_modules', import.meta.url)), join(directory, 'node_modules'), 'dir');
    const source = join(workspace, 'src', 'index.ts');
    await writeFile(source, (await readFile(source, 'utf8')).replace("z.literal('ok')", "z.literal('changed')"));
    const result = spawnSync('npm', ['run', '--silent', 'openapi'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(result.status, 0, `stdout: ${result.stdout}\nstderr: ${result.stderr}`);
    assert.equal(JSON.parse(await readFile(join(workspace, 'openapi.json'), 'utf8')).components.schemas.HealthResponse.properties.status.const, 'changed');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('workspace OpenAPI check rebuilds changed source before comparison', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-openapi-source-'));
  const workspace = join(directory, 'packages', 'contracts');
  try {
    await mkdir(workspace, { recursive: true });
    for (const path of ['src', 'dist', 'scripts']) await cp(new URL(`../${path}`, import.meta.url), join(workspace, path), { recursive: true });
    for (const path of ['package.json', 'tsconfig.json', 'openapi.json']) await copyFile(new URL(`../${path}`, import.meta.url), join(workspace, path));
    await cp(new URL('../../../tsconfig.base.json', import.meta.url), join(directory, 'tsconfig.base.json'));
    await symlink(fileURLToPath(new URL('../../../node_modules', import.meta.url)), join(directory, 'node_modules'), 'dir');
    const source = join(workspace, 'src', 'index.ts');
    const previous = await readFile(source, 'utf8');
    await writeFile(source, previous.replace("z.literal('ok')", "z.literal('changed')"));
    const before = await readFile(join(workspace, 'openapi.json'), 'utf8');
    const result = spawnSync('npm', ['run', '--silent', 'check:openapi'], { cwd: workspace, encoding: 'utf8' });
    assert.equal(result.status, 1, `stdout: ${result.stdout}\nstderr: ${result.stderr}`);
    assert.match(result.stderr, /OpenAPI is stale/);
    assert.equal(await readFile(join(workspace, 'openapi.json'), 'utf8'), before);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('OpenAPI check rejects a stale document without changing it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rma-openapi-'));
  try {
    await cp(new URL('../scripts', import.meta.url), join(directory, 'scripts'), { recursive: true });
    await cp(new URL('../dist', import.meta.url), join(directory, 'dist'), { recursive: true });
    await symlink(fileURLToPath(new URL('../../../node_modules', import.meta.url)), join(directory, 'node_modules'), 'dir');
    await writeFile(join(directory, 'package.json'), '{"type":"module"}\n');
    await writeFile(join(directory, 'openapi.json'), '{}\n');
    const result = spawnSync(process.execPath, ['scripts/openapi.mjs', '--check'], { cwd: directory, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'OpenAPI is stale; run npm run openapi --workspace @rma/contracts\n');
    assert.equal(await readFile(join(directory, 'openapi.json'), 'utf8'), '{}\n');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
