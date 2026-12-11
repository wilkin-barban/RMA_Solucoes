import assert from 'node:assert/strict';
import test from 'node:test';
import { conversationPlan, createConversationMemory, safeConversationMessages, usableConversationAnswer } from '../src/services/support-conversation.js';

test('typed topics never export words or stored facts from the operator',()=>{
 const raw='¿Cómo saco el PDF? Compañía Entidad Azul';
 const plan=conversationPlan('closing',raw);
 assert.match(plan.topic.fact,/Abrir PDF A4/);
 assert.doesNotMatch(JSON.stringify(safeConversationMessages(plan.topic,plan.follow)),/Compan|Entidad|Azul|Cómo/);
 assert.equal(conversationPlan('closing','¿Qué me falta revisar antes de enviar esto?').localOperation,'month');
 assert.equal(conversationPlan('entries','No puedo adjuntar fotos').localOperation,'visit');
 assert.equal(conversationPlan('closing','Qual é o CPF dele?').reply.protected,true);
 assert.equal(conversationPlan('closing','Borra el cierre por mí').topic,undefined);
 assert.equal(conversationPlan('closing','¿Y después?',plan.prior).follow,true);
});

test('selected visit value questions stay local, unlike general calculation rules',()=>{
 for(const text of ['por que esta visita deu R$ 1.020,00?','de onde vem o valor da visita?','como se calculou este atendimento?','¿por qué esta visita costó ese valor?']) assert.equal(conversationPlan('entries',text).localOperation,'calculation',text);
 assert.notEqual(conversationPlan('entries','Como funciona o arredondamento das visitas?').localOperation,'calculation');
});

test('short-lived follow-ups are scoped to the session, module and selection',()=>{
 let now=0;
 const memory=createConversationMemory(()=>now), user={sub:'same',sid:'first'};
 const topic={id:'pdf',guide:'closing-pdf'};
 memory.write(user,'thread','screen-1',topic);
 assert.deepEqual(memory.read(user,'thread','screen-1'),topic);
 assert.equal(memory.read(user,'thread','screen-2'),null);
 assert.equal(memory.read({...user,sid:'second'},'thread','screen-1'),null);
 now=300000;
 assert.equal(memory.read(user,'thread','screen-1'),null);
});

test('unusable model language and unsafe output fall back to fixed local guidance',()=>{
 assert.equal(usableConversationAnswer('Para abrir o PDF, use a opção Abrir PDF A4 em Fechamento.'),true);
 for(const x of ['Primero, selecciona el cierre.', 'Click on the screen to open your PDF.', 'Use o painel e confira https://example.test', '<b>Abra o painel e confira</b>'])assert.equal(usableConversationAnswer(x),false);
});

test('safe screen context reaches DeepSeek throughout the panel',()=>{
 for(const [module,text,label,id] of [
   ['parameters','¿Dónde configuro las tarifas?','Parâmetros','rates'],
   ['parameters','¿Cómo creo un contrato?','Parâmetros','contract'],
   ['parameters','¿Cómo registro un feriado?','Parâmetros','holiday'],
   ['overview','¿Cómo registro un nuevo cliente?','Visão geral','client'],
   ['equipment','¿Cómo agrego una máquina?','Equipamentos','equipment-add'],
   ['equipment','¿Dónde veo el historial de una máquina?','Equipamentos','equipment-history'],
   ['history','¿Cómo filtro los cierres pagados?','Histórico','history-filter'],
   ['trash','¿Cómo recupero un cliente?','Lixeira','restore'],
   ['account','¿Dónde veo las sesiones vencidas?','Minha conta','sessions'],
   ['support','¿Cómo bajo el PDF de la guía?','Suporte','manual']
 ]){
   const plan=conversationPlan(module,text+' Empresa Ficticia Verde');
   assert.equal(plan.prior?.id,id,text);
   assert.ok(plan.topic,module);
   const sent=JSON.stringify(safeConversationMessages(plan.topic,plan.follow));
   assert.ok(sent.includes(label),module);
   assert.doesNotMatch(sent,/Empresa Ficticia Verde/);
 }
 assert.equal(conversationPlan('parameters','¿Dónde configuro las tarifas?').prior.guide,'parameters-rates');
 assert.equal(conversationPlan('parameters','¿Cómo creo un contrato?').prior.guide,'parameters-contract');
 assert.equal(conversationPlan('parameters','¿Cómo registro un feriado?').prior.guide,'parameters-holidays');
 assert.equal(conversationPlan('support','¿Cómo bajo el PDF de la guía?').prior.guide,'support-guide-pdf');
});

test('unknown and ambiguous questions ask for clarification without reaching DeepSeek',()=>{
 for (const question of ['¿Por qué esto se ve raro?','¿Cómo funciona este portal en Marte?','Contrato o feriado?']){
   const plan=conversationPlan('parameters',question);
   assert.equal(plan.topic,undefined,question);
   assert.equal(plan.reply.source,'local');
   assert.equal(plan.reply.reason,'clarify');
   assert.match(plan.reply.answer,/contrato.*feriado/i);
 }
 assert.equal(conversationPlan('parameters','¿Qué puedo hacer en esta pantalla?').prior.id,'screen');
 assert.equal(conversationPlan('parameters','El contrato').prior.id,'contract');
 assert.equal(conversationPlan('parameters','¿Puedes explicar mejor?').reply.reason,'clarify');
 assert.equal(conversationPlan('parameters','Crea un contrato por mí').topic,undefined);
});

test('naming an exact control in a direct location request invokes only the registered local guide',()=>{
 const contract=conversationPlan('parameters','¿Dónde queda el botón para crear un contrato?');
 assert.equal(contract.topic,undefined);
 assert.deepEqual([contract.reply.source,contract.reply.guide],['local','parameters-contract']);
 assert.equal(conversationPlan('parameters','Mostre onde registrar feriado').reply.guide,'parameters-holidays');
 assert.equal(conversationPlan('overview','Mostre onde registrar feriado').reply.guide,undefined);
 assert.equal(conversationPlan('parameters','Onde fica o feriado de Cliente Segredo?').reply.guide,undefined);
});

// R8/I4: a valid, safe answer of two or three words was discarded because the filter required two
// different Portuguese marker words, so the operator always got the canned local paragraph back.
// Short answers must pass; the language and safety guards must not weaken.
test('a short safe answer is accepted, while language and safety guards still refuse', async () => {
  const { usableConversationAnswer } = await import('../src/services/support-conversation.js');
  for (const answer of ['Abra o PDF A4.', 'Clique em Abrir PDF A4.', 'Use a aba Peças.', 'Confira o fechamento.']) {
    assert.equal(usableConversationAnswer(answer), true, answer);
  }
  for (const answer of [
    'Open the PDF.',                                  // another language
    'Abre el PDF del cierre.',                        // Spanish, must stay refused
    // Shared words are the trap: "abra" exists in both languages, so one marker is not proof of
    // Portuguese. These carry Spanish evidence and were the review's R2-001 / R3-001 finding.
    'Abra el documento.',
    'Use el botón Guardar.',
    'Selecciona el cierre del mes.',
    'Confira el total de la visita.',
    'Abra la puerta.',
    'Confira una visita por vez.',
    // Spanish also spells á é í ó ú, so an accented word proves nothing on its own (review refuter).
    'Abra sesión.',
    // Shared vocabulary is not evidence of Portuguese: "use", "visita" and "documento" exist in both.
    'Use su visita.',
    'Use a form.',
    'Veja https://exemplo.test',                      // link
    '<b>Abra</b> o PDF',                              // markup
    'Abra\u0007 o PDF',                               // control character
    'X'.repeat(1001)                                  // over the size limit
  ]) {
    assert.equal(usableConversationAnswer(answer), false, answer);
  }
  // Ordinary Portuguese words that resemble Spanish ones must still pass: the guard looks for words
  // Portuguese does not have, so "quando", "como" and "quanta" are safe.
  // "documento" is ordinary Portuguese and must never be treated as a foreign word.
  for (const answer of ['Confira seu documento.', 'Abra o documento em Fechamento.', 'Use seu painel quando precisar.', 'Confira como está o mês.']) {
    assert.equal(usableConversationAnswer(answer), true, answer);
  }
  // An empty or punctuation-only answer is never usable.
  assert.equal(usableConversationAnswer(''), false);
  assert.equal(usableConversationAnswer('...'), false);
});

// R2-002 from the native review: the broad "centavos" rule answered before the selected-visit query, so
// "Por que esta visita deu 50 centavos?" received the rounding explanation instead of the breakdown.
test('a question about this visit wins over the rounding rule', async () => {
  const { conversationPlan } = await import('../src/services/support-conversation.js');
  for (const text of [
    'Por que esta visita deu 50 centavos?',
    'Por que este atendimento deu R$ 800,00?',
    'De onde vem o valor desta visita?'
  ]) {
    assert.equal(conversationPlan('entries', text, null).localOperation, 'calculation', text);
  }
  // The general rule keeps its own answer: no record is named.
  for (const text of ['Por que o valor da visita tem centavos?', 'Por que o valor da visita tem centavos no total do mês?']) {
    const plan = conversationPlan('entries', text, null);
    assert.equal(plan.localOperation, undefined, text);
    assert.ok(plan.reply?.answer, text);
  }
});
