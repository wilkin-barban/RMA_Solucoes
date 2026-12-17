import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptGuideNavigation, controlCatalog, controlReply, interpretControlQuestion,
  navigationModule, panelLabels, paymentNavigationMessage
} from '../src/modules/support-controls.mjs';
import { tutorialScripts } from '../src/modules/support-tutorial.mjs';

// The mascot chat may really open a menu module; nothing else is ever run.

test('only an exact nav-* entry for a known panel is navigation', () => {
  for (const module of Object.keys(panelLabels)) {
    assert.equal(navigationModule('nav-' + module), module, module);
    assert.equal(navigationModule('nav-' + module, 'local'), module, module);
    assert.ok(controlCatalog.some(entry => entry.id === 'nav-' + module && entry.global), module);
  }
  // Controls that navigate or act in the shell but are not menu entries stay
  // highlight-only, and so does everything that writes, pays or deletes.
  for (const id of [
    'global-account', 'overview-history', 'overview-client-wizard', 'overview-parts',
    'entries-save', 'entries-remove', 'closing-register-payment', 'closing-bill',
    'global-logout', 'global-confirm', 'mascot-radar-open-closing',
    'nav-', 'nav-unknown', 'nav-entries-extra', 'nav-__proto__', 'nav-constructor',
    'NAV-entries', ' nav-entries', 'nav-entries ', 'naventries', '', null, undefined, 42, {}
  ]) {
    assert.equal(navigationModule(id), null, String(id));
    let calls = 0;
    assert.deepEqual(attemptGuideNavigation(id, 'local', () => { calls += 1; return true; }), { kind: 'guide' }, String(id));
    assert.equal(calls, 0, `navigation must not run for ${String(id)}`);
  }
});

test('the tutorial keeps pointing at the menu entry and never navigates', () => {
  for (const module of Object.keys(panelLabels)) {
    assert.ok(tutorialScripts[module].some(step => step.target === 'nav-' + module), `${module} tutorial still points at its menu entry`);
    assert.equal(navigationModule('nav-' + module, 'tutorial'), null, module);
    let calls = 0;
    assert.deepEqual(attemptGuideNavigation('nav-' + module, 'tutorial', () => { calls += 1; return true; }), { kind: 'guide' }, module);
    assert.equal(calls, 0, module);
  }
});

test('only an explicit shell success is navigation; a silent refusal is blocked', () => {
  const opened = [];
  assert.deepEqual(
    attemptGuideNavigation('nav-entries', 'local', module => { opened.push(module); return true; }),
    { kind: 'navigated', module: 'entries' }
  );
  assert.deepEqual(opened, ['entries']);
  // The payment lock returns false today and returned nothing before: neither
  // may be read as the module having opened.
  for (const refuse of [() => false, () => undefined, () => null]) {
    assert.deepEqual(attemptGuideNavigation('nav-entries', 'local', refuse),
      { kind: 'blocked', module: 'entries', message: paymentNavigationMessage });
  }
  assert.match(paymentNavigationMessage, /pagamento pendente ou não confirmado/);
  assert.match(paymentNavigationMessage, /Continuar navegando mesmo assim/);
  // No shell callback (an isolated mount) degrades to the visual guide.
  assert.deepEqual(attemptGuideNavigation('nav-entries', 'local', undefined), { kind: 'guide' });
});

test('under the payment lock a module request explains the lock, with no guide or button', () => {
  const mustNotInspect = () => { throw Error('a menu entry must not inspect as a DOM control'); };
  for (const question of ['Mostrar Lançamentos', 'Para que serve Lançamentos?']) {
    const match = interpretControlQuestion(question, 'support', null);
    assert.equal(match?.entry?.id, 'nav-entries', question);
    const reply = controlReply(match, 'support', mustNotInspect, { navigationBlocked: true });
    assert.equal(reply.guide, undefined, question);
    assert.equal(reply.control, undefined, question);
    assert.ok(reply.answer.endsWith(paymentNavigationMessage), question);
    assert.equal(reply.answer.split(paymentNavigationMessage).length - 1, 1, 'one message, not a stack');
    assert.doesNotMatch(reply.answer, /controle está desabilitado/, question);
  }
  // Unlocked, the same direct request is the guide request the chat turns
  // into real navigation, and the explanation offers its Mostrar button.
  // Neither depends on the menu node being visible in this viewport.
  assert.equal(controlReply(interpretControlQuestion('Mostrar Lançamentos', 'support', null), 'support', mustNotInspect).guide, 'nav-entries');
  assert.equal(controlReply(interpretControlQuestion('Para que serve Lançamentos?', 'support', null), 'support', mustNotInspect).control, 'nav-entries');
});

test('a control in another module offers its module unlocked and explains the lock locked', () => {
  const match = interpretControlQuestion('Onde fica Salvar lançamento?', 'support', null);
  assert.equal(match?.entry?.id, 'entries-save');
  const unlocked = controlReply(match, 'support', () => { throw Error('opening a module must not inspect its menu node'); });
  assert.equal(unlocked.control, 'nav-entries', 'Mostrar Lançamentos is the offered action');
  assert.equal(unlocked.guide, undefined);

  const locked = controlReply(match, 'support', () => { throw Error('locked menu must not be inspected'); }, { navigationBlocked: true });
  assert.equal(locked.control, undefined);
  assert.equal(locked.guide, undefined);
  assert.match(locked.answer, /Ele fica em Lançamentos\./);
  assert.ok(locked.answer.endsWith(paymentNavigationMessage));
  assert.doesNotMatch(locked.answer, /Abra esse módulo/, 'never tell the operator to open what the shell refuses');
});

test('a disabled non-navigation control keeps its own explanation under the lock', () => {
  const match = interpretControlQuestion('Onde fica Salvar lançamento?', 'entries', null);
  const reply = controlReply(match, 'entries', () => ({ status: 'disabled' }), { navigationBlocked: true });
  assert.match(reply.answer, /controle está desabilitado agora/);
  assert.doesNotMatch(reply.answer, /Não posso trocar de módulo/);
  assert.equal(reply.guide, undefined);
});

test('the catalogue tells the new truth about Mostrar controle', () => {
  const entry = controlCatalog.find(item => item.id === 'mascot-show-control');
  assert.match(entry.tip, /Para um módulo do menu, abre esse módulo/);
  assert.match(entry.tip, /qualquer outro controle, só destaca a opção, sem clicar nem executar a ação/);
  assert.doesNotMatch(entry.tip, /Só destaca a opção, sem clicar\.$/);
});
