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
 for(const [module,text,label] of [
   ['parameters','¿Dónde configuro las tarifas?','Parâmetros'],
   ['equipment','¿Cómo empiezo aquí?','Equipamentos'],
   ['history','¿Qué hago en esta pantalla?','Histórico'],
   ['trash','¿Cómo funciona?','Lixeira'],
   ['account','¿Cómo funciona?','Minha conta'],
   ['support','¿Cómo funciona?','Soporte']
 ]){
   const plan=conversationPlan(module,text+' Empresa Ficticia Verde');
   assert.ok(plan.topic,module);
   const sent=JSON.stringify(safeConversationMessages(plan.topic,plan.follow));
   assert.ok(sent.includes(label),module);
   assert.doesNotMatch(sent,/Empresa Ficticia Verde/);
 }
 assert.equal(conversationPlan('parameters','¿Dónde configuro las tarifas?').prior.guide,'parameters-rates');
});
