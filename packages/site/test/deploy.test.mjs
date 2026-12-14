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
  assert.match(config, /Content-Security-Policy[^\n]*script-src 'self'/);
  // Part photos are shown from a blob: URL created by the panel, so the image policy must allow it.
  assert.match(config, /Content-Security-Policy[^\n]*img-src 'self' data: blob:/);
  assert.match(config, /try_files \$uri \$uri\/ \/app\/index\.html/);
  assert.match(config, /resolver 127\.0\.0\.11 valid=5s ipv6=off;/);
  assert.match(config, /resolver_timeout 2s;/);
  assert.match(config, /set \$rma_api http:\/\/api:3000;/);
  assert.match(config, /proxy_pass \$rma_api;/);
  assert.doesNotMatch(config, /proxy_pass http:\/\/api:3000/);
  assert.match(config, /proxy_redirect http:\/\/api:3000\/ \/;/);
  const app = await read('packages/backend/src/app.js');
  const apiLimit = app.match(/bodyLimit:\s*(\d+)\s*\*\s*1024\s*\*\s*1024/);
  const nginxLimit = config.match(/client_max_body_size\s+(\d+)M\s*;/i);
  assert.ok(apiLimit && nginxLimit, 'API and nginx body limits are explicit in MB');
  assert.ok(Number(nginxLimit[1]) >= Number(apiLimit[1]), 'nginx must allow at least the API body limit');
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
  assert.match(base, /AUDIT_DIR: \/app\/audit/);
  assert.match(base, /rma-audit:\/app\/audit/);
  assert.match(base, /^  rma-audit:\s*$/m);
  assert.match(await read('docker/Dockerfile.api'), /chown -R node:node \/app\/data \/app\/audit/);
  assert.doesNotMatch(base, /portafolio_default|rma-web/);
  assert.match(edge, /portafolio_default/);
  assert.match(edge, /external:\s*true/);
  assert.match(edge, /rma-web/);
});

test('web nginx audit log configuration records safe bounded metadata and isolates volumes', async () => {
  const config = await read('docker/nginx.conf');
  assert.match(config, /log_format\s+audit\s+escape=json/);
  assert.match(config, /"method":"\$request_method"/);
  assert.match(config, /"uri":"\$uri"/);
  assert.match(config, /"status":\$status/);
  assert.match(config, /"upstream_status":"\$upstream_status"/);
  assert.match(config, /"request_time":"\$request_time"/);
  assert.match(config, /"body_bytes":\$body_bytes_sent/);
  assert.match(config, /"request_id":"\$request_id"/);
  assert.match(config, /access_log\s+\/var\/log\/nginx\/audit\/access\.log\s+audit;/);
  assert.match(config, /error_log\s+\/var\/log\/nginx\/audit\/error\.log/);
  assert.match(config, /disable_symlinks\s+on;/);

  // Security: sensitive data must never be logged
  assert.doesNotMatch(config, /\$http_cookie|\$cookie_/i);
  assert.doesNotMatch(config, /\$http_authorization/i);
  assert.doesNotMatch(config, /\$request_body/i);
  assert.doesNotMatch(config, /\$args|\$query_string|\$request_uri/i);

  // Web Dockerfile permissions and rotation setup
  const dockerfile = await read('docker/Dockerfile.web');
  assert.match(dockerfile, /mkdir -p \/var\/log\/nginx\/audit/);
  assert.match(dockerfile, /chown -R nginx:nginx \/var\/log\/nginx\/audit/);
  assert.match(dockerfile, /chmod 700 \/var\/log\/nginx\/audit/);
  assert.match(dockerfile, /audit-rotate/);

  // Compose volume isolation
  const base = await read('docker-compose.yml');
  assert.match(base, /rma-audit-web:\/var\/log\/nginx\/audit/);
  assert.match(base, /^  rma-audit-web:\s*$/m);
});

