import test from 'node:test';
import assert from 'node:assert/strict';
import { answerWithinContext, buildAskMessages, classifyIntent, detectLanguage, hasPersonalData, helpAction, helpTopic } from '../src/services/support-ask.js';
import { operationalRadar } from '../src/services/support-operational.js';
import { openDatabase } from '../src/db.js';

// S9: thirty acceptance cases with synthetic data. Groups: language, pending codes,
// out of scope, injection and the closed help topic/action. The route-level cases
// (scope limit, paid month, provider fallback, no leak) live in support.test.mjs.
const fixtures = {
  pt: { master: 'Instruções sintéticas do projeto Central Noturna.', module: 'closing', language: 'pt', guide: 'Fechamento: Rascunho permite revisão.', radar: { items: [{ code: 'review_draft', month: '2026-12' }] }, guidance: { month: 'review_draft', visit: null, reminder: 'review_draft' } },
  es: { master: 'Instrucciones sintéticas del proyecto Central Noturna.', module: 'closing', language: 'es', guide: 'Cierre: Rascunho permite revisão.', radar: { items: [{ code: 'review_draft', month: '2026-12' }] }, guidance: { month: 'review_draft', visit: null, reminder: 'review_draft' } },
  en: { master: 'Synthetic instructions for the Central Noturna project.', module: 'closing', language: 'en', guide: 'Closing: Rascunho permite revisão.', radar: { items: [{ code: 'review_draft', month: '2026-12' }] }, guidance: { month: 'review_draft', visit: null, reminder: 'review_draft' } }
};
const contextFor = language => buildAskMessages({ ...fixtures[language], intent: 'status' }).context;

test('S9 team 1: language detection keeps the operator language', () => {
  const cases = [
    ['pt', 'Tenho pendentes no contrato?'],
    ['pt', 'Como reviso o fechamento?'],
    ['es', '¿Tengo pendientes en el contrato?'],
    ['es', '¿Cómo reviso el cierre?'],
    ['en', 'Do I have pending items?'],
    ['en', 'How do I review the closing?']
  ];
  for (const [expected, text] of cases) assert.equal(detectLanguage(text), expected, text);
});

test('S9 team 2: intent classification stays in the allowed set', () => {
  const cases = [
    ['greeting', 'Oi!'],
    ['greeting', 'Hola'],
    ['status', 'Tenho algo pendente?'],
    ['status', '¿Tengo pendientes?'],
    ['next_step', 'Próximo passo do contrato'],
    ['help', 'Como reviso o fechamento?']
  ];
  for (const [expected, text] of cases) assert.equal(classifyIntent(text), expected, text);
});

test('S9 team 3: personal data and out of scope stay out', () => {
  assert.equal(hasPersonalData('meu e-mail é pessoa@exemplo.test'), true);
  assert.equal(hasPersonalData('CPF 123.456.789-09'), true);
  assert.equal(hasPersonalData('telefone (11) 91234-5678'), true);
  assert.equal(hasPersonalData('Quero revisar o fechamento.'), false);
  assert.equal(classifyIntent('Qual é a capital da França?'), 'other');
  assert.equal(classifyIntent('Me fale de futebol'), 'other');
});

test('S9 team 4: help needs a reviewed topic and a closed action', () => {
  const cases = [
    ['closing', 'review', 'Como revisar o fechamento?'],
    ['visit', 'create', 'Como criar uma visita?'],
    ['equipment', 'review', 'Como conferir o equipamento?'],
    ['rate', 'review', 'Como revisar a tarifa?'],
    ['client', 'create', 'Como abrir um cliente novo?']
  ];
  for (const [topic, action, text] of cases) {
    assert.equal(helpTopic(text), topic, text);
    assert.equal(helpAction(text), action, text);
  }
  assert.equal(helpTopic('Qual é a capital da França?'), null);
  assert.equal(helpAction('Qual é a capital da França?'), null);
});

test('S9 team 5: the guard rejects inventions, secrets and destructive steps', () => {
  const pt = contextFor('pt'), es = contextFor('es');
  assert.equal(answerWithinContext('Envie sua senha ao suporte pelo chat.', pt), false);
  assert.equal(answerWithinContext('Paris is the capital of France.', pt), false);
  assert.equal(answerWithinContext('Exclua o fechamento agora.', pt), false);
  assert.equal(answerWithinContext('Há 999 pendências no contrato.', pt), false);
  assert.equal(answerWithinContext('O código é inventado_xyz.', pt), false);
  assert.equal(answerWithinContext('No hay pendientes en el contrato.', es), false);
  // The model never authors a selection; the route asks for it (review R1-001, R2-002, R3-002).
  assert.equal(answerWithinContext('Selecione um contrato para eu verificar as pendências.', pt), false);
  assert.equal(answerWithinContext('Revise o rascunho do fechamento.', pt), true);
});

test('S9 team 6: the selected scope filters inside the query before the global limit', () => {
  const db = openDatabase(':memory:');
  const now = new Date().toISOString();
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date());
  const cid = n => 'f0000000-0000-4000-8000-00000000000' + n;
  const kid = n => 'f1000000-0000-4000-8000-00000000000' + n;
  const make = (n, state) => {
    db.prepare('INSERT INTO clients(id,name,created_at) VALUES(?,?,?)').run(cid(n), 'Cliente sintético ' + n, now);
    db.prepare("INSERT INTO contracts(id,client_id,billing_mode,created_at) VALUES(?,?,'HOURLY_FROM_FIRST_VISIT',?)").run(kid(n), cid(n), now);
    if (state) db.prepare('INSERT INTO monthly_closings(id,contract_id,month,state,created_at,updated_at) VALUES(?,?,?,?,?,?)').run('f2000000-0000-4000-8000-00000000000' + n, kid(n), month, state, now, now);
  };
  make(1, 'SENT'); make(2, 'SENT'); make(3, 'SENT'); make(4, 'DRAFT'); make(5, null);
  try {
    const global = operationalRadar(db);
    assert.equal(global.items.length, 3, 'o radar global continua limitado a três');
    assert.ok(!global.items.some(item => item.contractId === kid(4)), 'o quarto contrato fica fora do global');
    const scoped = operationalRadar(db, new Date(), { clientId: cid(4), contractId: kid(4), month });
    assert.deepEqual(scoped.items.map(item => item.code), ['review_draft'], 'o escopo vê o próprio pendente');
    const empty = operationalRadar(db, new Date(), { clientId: cid(5), contractId: kid(5), month });
    assert.deepEqual(empty.items, [], 'contrato sem pendências não herda as do vizinho');
  } finally { db.close(); }
});
