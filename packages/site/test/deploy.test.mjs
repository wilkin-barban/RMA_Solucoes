import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('container build excludes generated and private inputs', async () => {
  const ignore = await read('.dockerignore');
  for (const entry of ['.git', 'node_modules', '.astro', 'dist', 'inputs', 'prototypes', 'odd', '*.xlsx', '*.xlsm', '*.xls', '.env*']) {
    assert.ok(ignore.split(/\r?\n/).includes(entry), `missing ${entry}`);
  }
  const dockerfile = await read('docker/Dockerfile.web');
  assert.match(dockerfile, /FROM node:22\.23\.4-bookworm-slim AS build/i);
  assert.match(dockerfile, /RUN npm ci/);
  assert.match(dockerfile, /COPY packages\/contracts\/ packages\/contracts\//);
  assert.match(dockerfile, /COPY tsconfig\.base\.json/);
  assert.match(dockerfile, /RUN npm run build/);
  assert.match(dockerfile, /FROM nginx:1\.27-alpine/i);
  assert.match(dockerfile, /packages\/site\/dist\/?\s+\/usr\/share\/nginx\/html/);
  assert.match(dockerfile, /packages\/web\/dist\/?\s+\/usr\/share\/nginx\/html\/app/);
  const api = await read('docker/Dockerfile.api');
  assert.match(api, /^FROM node:22\.23\.4-bookworm-slim AS build/m);
  assert.match(api, /RUN npm ci --omit=dev/);
  assert.match(api, /USER node/);
  assert.match(api, /HEALTHCHECK/);
  assert.match(api, /packages\/backend\/src\/server\.js/);
});

test('web nginx serves static content and isolates cache security headers', async () => {
  const config = await read('docker/nginx.conf');
  for (const rule of [/listen\s+80\s*;/, /server_tokens\s+off\s*;/, /gzip\s+on\s*;/, /error_page\s+404\s+\/404\.html\s*;/]) assert.match(config, rule);
  assert.doesNotMatch(config, /Strict-Transport-Security/i);
  for (const path of ['/_astro/', '/fonts/']) {
    const block = config.match(new RegExp(`location\\s+\\^~\\s+${path.replaceAll('/', '\\/')}\\s*\\{([^}]+)\\}`));
    assert.ok(block, `missing cache location ${path}`);
    for (const header of ['immutable', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy']) assert.ok(block[1].includes(header), `missing ${header} in ${path}`);
  }
  for (const route of ['/app/', '/api/']) assert.match(config, new RegExp(`location\\s+\\^~\\s+${route.replaceAll('/', '\\/')}`));
  assert.match(config, /try_files \$uri \$uri\/ \/app\/index\.html/);
  assert.match(config, /proxy_pass http:\/\/api:3000/);
  assert.match(config, /set \$forwarded_proto \$http_x_forwarded_proto/);
  assert.match(config, /if \(\$forwarded_proto = ""\) \{ set \$forwarded_proto \$scheme; \}/);
  assert.match(config, /proxy_set_header X-Forwarded-Proto \$forwarded_proto/);
  assert.doesNotMatch(config, /proxy_set_header X-Forwarded-Proto https/);
  assert.doesNotMatch(config, /Strict-Transport-Security/i);
});

test('compose keeps standalone defaults separate from the optional shared edge', async () => {
  const base = await read('docker-compose.yml');
  const edge = await read('docker-compose.edge.yml');
  for (const value of ['rma-solucoes-web', '${WEB_BIND:-127.0.0.1}:${WEB_PORT:-8088}:80', 'http://127.0.0.1/', 'unless-stopped', 'rma-solucoes-api', 'JWT_SECRET: ${JWT_SECRET:?JWT_SECRET is required}', 'rma-data:/app/data']) assert.ok(base.includes(value), value);
  assert.doesNotMatch(base, /portafolio_default|rma-web/);
  assert.match(edge, /portafolio_default/);
  assert.match(edge, /external:\s*true/);
  assert.match(edge, /rma-web/);
});
