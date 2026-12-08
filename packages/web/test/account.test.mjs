import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { parameterError } from '../src/api.js';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Account.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

const shared = { user: { name: 'Ronaldo Mendes', email: 'rmasolucoes@outlook.com.br' }, onUserChange: () => {}, onLogout: () => {} };
const render = overrides => renderToStaticMarkup(React.createElement(module.exports.default, { shared: { ...shared, ...overrides } }));

test('account module exposes profile and password forms without leaking credentials', () => {
  const html = render();
  for (const label of ['Nome completo', 'E-mail de acesso', 'Senha atual', 'Nova senha', 'Confirmar nova senha', 'Salvar dados', 'Alterar senha']) assert.ok(html.includes(label), label);
  assert.match(html, /type="password"/);
  assert.match(html, /autoComplete="current-password"/);
  assert.match(html, /rmasolucoes@outlook\.com\.br/);
  assert.doesNotMatch(html, /scrypt\$|accessToken|refreshToken/);
});

test('account shows the creation date and an unanswered session list without claiming zero sessions', () => {
  const html = render();
  assert.match(html, /Conta criada/);
  assert.match(html, /Conta criada: carregando a data do servidor/);
  assert.match(html, /Sessões abertas/);
  assert.match(html, /Carregando sessões/);
  assert.doesNotMatch(html, /Nenhuma outra sessão|não informou nenhuma sessão/i);

  const dated = render({ user: { ...shared.user, createdAt: '2026-01-05T12:15:00.000Z' } });
  assert.match(dated, /Conta criada em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/);
  assert.doesNotMatch(dated, /Conta criada: carregando/);
});

test('account documents that recovery codes are shown once and never listed again', () => {
  const html = render({ user: { ...shared.user, mfaEnabled: true } });
  assert.match(html, /exibidos uma única vez/i);
  assert.match(html, /nunca mostra códigos antigos/i);
  assert.doesNotMatch(html, /<code>/);
  assert.match(html, /Gerar novos códigos de recuperação/);
});

test('account credential errors explain the cause and action', () => {
  assert.match(parameterError({ payload: { error: 'invalid_current_password' } }), /senha atual não confere/i);
  assert.match(parameterError({ payload: { error: 'email_in_use' } }), /já está em uso/i);
  assert.match(parameterError({ payload: { error: 'password_unchanged' } }), /diferente da senha atual/i);
});
