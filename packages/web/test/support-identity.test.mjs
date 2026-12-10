import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { firstProfileName, mascotGreeting, normalizeMascotName, readMascotName, saveMascotName, claimNamingInvite, namingInterval } from '../src/modules/support-identity.mjs';

const storage = () => {
  const entries = new Map();
  return {getItem: key => entries.get(key) ?? null, setItem: (key,value) => entries.set(key,value)};
};

test('uses the authenticated display name, never a login or a literal placeholder', () => {
  assert.equal(firstProfileName('  Ronaldo Almeida  '), 'Ronaldo');
  assert.equal(firstProfileName('Érica da Silva'), 'Érica');
  assert.equal(firstProfileName('qa@example.test'), '');
  assert.equal(firstProfileName(null), '');
  assert.equal(mascotGreeting('Ronaldo Almeida', ''), 'Oi, Ronaldo! Sou a mascote da Central Noturna. Como posso te ajudar?');
  assert.equal(mascotGreeting(null, 'Engrenô'), 'Oi! Eu sou Engrenô. Como posso te ajudar na Central Noturna?');
});

test('nickname validation and storage are isolated to the authenticated profile', () => {
  const saved = storage();
  assert.equal(normalizeMascotName('   Engreno\u0302  da RMA '), 'Engrenô da RMA');
  for (const name of ['','   ','  x  ','<b>','oi\noutro','http://example.test','a'.repeat(33)]) {
    assert.equal(normalizeMascotName(name), '');
    assert.equal(saveMascotName(saved, 'admin-a', name), false);
  }
  assert.equal(saveMascotName(saved, 'admin-a', 'Engrenô'), true);
  assert.equal(readMascotName(saved, 'admin-a'), 'Engrenô');
  assert.equal(readMascotName(saved, 'admin-b'), '');
  assert.equal(saveMascotName(null, 'admin-a', 'Engrenô'), false);
});

test('naming invitation is claimed once per seven days, never when already named', () => {
  const saved = storage(), now = 1767290000000;
  assert.equal(claimNamingInvite(saved, 'admin-a', now), true);
  assert.equal(claimNamingInvite(saved, 'admin-a', now + 100), false);
  assert.equal(claimNamingInvite(saved, 'admin-a', now + namingInterval - 1), false);
  assert.equal(claimNamingInvite(saved, 'admin-b', now + 100), true);
  assert.equal(claimNamingInvite(saved, 'admin-a', now + namingInterval), true);
  saveMascotName(saved, 'admin-a', 'Engrenô');
  assert.equal(claimNamingInvite(saved, 'admin-a', now + 3*namingInterval), false);
  assert.equal(claimNamingInvite(null, 'admin-a', now), false);
});

test('the authenticated profile is consumed only in the UI and not in the DeepSeek request', async () => {
  const read = file => readFile(new URL(file,import.meta.url), 'utf8');
  const [app, component] = await Promise.all([read('../src/App.jsx'),read('../src/modules/Support.jsx')]);
  assert.match(app, /<SupportMascot\b[^>]*profileName=\{user\.name\}/);
  const call = component.split('\n').find(line=>line.includes('await api.supportConversation('));
  assert.equal(call?.trim(),'const response=await api.supportConversation({module,thread:thread.current,text,...(cleanScope?{scope:cleanScope}:{})});');
  assert.match(component, /claimNamingInvite\(browserMascotStorage\(\),userId\)/);
});
