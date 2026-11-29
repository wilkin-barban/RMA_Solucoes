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

test('account module exposes profile and password forms without leaking credentials', () => {
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { shared: { user: { name: 'Ronaldo Mendes', email: 'rmasolucoes@outlook.com.br' }, onUserChange: () => {}, onLogout: () => {} } }));
  for (const label of ['Nome completo', 'E-mail de acesso', 'Senha atual', 'Nova senha', 'Confirmar nova senha', 'Salvar dados', 'Alterar senha']) assert.ok(html.includes(label), label);
  assert.match(html, /type="password"/);
  assert.match(html, /autoComplete="current-password"/);
  assert.match(html, /rmasolucoes@outlook\.com\.br/);
  assert.doesNotMatch(html, /scrypt\$|accessToken|refreshToken/);
});

test('account credential errors explain the cause and action', () => {
  assert.match(parameterError({ payload: { error: 'invalid_current_password' } }), /senha atual não confere/i);
  assert.match(parameterError({ payload: { error: 'email_in_use' } }), /já está em uso/i);
  assert.match(parameterError({ payload: { error: 'password_unchanged' } }), /diferente da senha atual/i);
});
