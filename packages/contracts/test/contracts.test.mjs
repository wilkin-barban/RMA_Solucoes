import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attendanceTypeSchema, billingModeSchema, healthResponseSchema } from '../dist/index.js';

const root = new URL('../', import.meta.url);

test('shared attendance and billing schemas accept only supported modes', () => {
  for (const value of ['BILLED', 'UNBILLED_SERVICE', 'ABSENCE']) assert.equal(attendanceTypeSchema.parse(value), value);
  for (const value of ['HOURLY_FROM_FIRST_VISIT', 'RETAINER_WITH_INCLUDED_VISITS']) assert.equal(billingModeSchema.parse(value), value);
  assert.equal(attendanceTypeSchema.safeParse('UNKNOWN').success, false);
  assert.equal(billingModeSchema.safeParse('UNKNOWN').success, false);
});

test('health DTO and generated OpenAPI describe the same status contract', async () => {
  assert.deepEqual(healthResponseSchema.parse({ status: 'ok' }), { status: 'ok' });
  assert.equal(healthResponseSchema.safeParse({ status: 'broken' }).success, false);
  const document = JSON.parse(await readFile(new URL('../openapi.json', import.meta.url), 'utf8'));
  assert.equal(document.openapi, '3.1.0');
  assert.ok(document.paths['/api/health'].get.responses['200']);
  for (const name of ['RateSchedule', 'VisitCalculation', 'VisitResult', 'ClosingTerms']) assert.ok(document.components.schemas[name], `missing ${name}`);
  assert.match(document.components.schemas.RateSchedule.description, /normalStart < normalEnd < extraEnd/);
  assert.match(document.components.schemas.VisitResult.description, /normalMinutes \+ extraMinutes \+ specialMinutes == totalMinutes/);
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/openapi.mjs', '--check'], { cwd: root, stdio: 'pipe' }));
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
