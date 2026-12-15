import assert from 'node:assert/strict';
import test from 'node:test';
import { conversationPlan, createConversationMemory, safeConversationMessages } from '../src/services/support-conversation.js';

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

// The panel no longer serves the model's prose, so there is no answer to classify: the catalogued fact
// is what the operator reads, whatever the provider would have written (decision after review rounds).
test('a catalogued question plans a local answer and never asks the model for prose',()=>{
 const plan=conversationPlan('closing','¿Cómo saco el PDF?');
 assert.ok(plan.topic, 'the topic is catalogued');
 assert.equal(plan.topic.fact.startsWith('Se o fechamento'), true);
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

test('closing the chat discards the session threads and leaves other sessions alone',()=>{
 let now=0;
 const memory=createConversationMemory(()=>now), user={sub:'same',sid:'first'};
 const topic={id:'pdf'};
 memory.write(user,'thread','screen',topic);
 memory.write({...user,sid:'other'},'thread','screen',topic);
 memory.clear(user);
 assert.equal(memory.read(user,'thread','screen'),null,'the closed session forgets its threads');
 assert.deepEqual(memory.read({...user,sid:'other'},'thread','screen'),topic,'another session is untouched');
});

test('the catalogued answer wraps the fact with one emoji and keeps the fact intact',async()=>{
 const {catalogAnswer}=await import('../src/services/support-conversation.js');
 for(const [module,text] of [
   ['closing','Como abro o PDF A4 do fechamento?'],
   ['parameters','Como registro um feriado?'],
   ['overview','Como cadastro um novo cliente e seu contrato inicial?']
 ]){
   const plan=conversationPlan(module,text);
   const answer=catalogAnswer(plan.topic);
   assert.ok(answer.includes(plan.topic.fact),text);
   assert.equal((answer.match(/\p{Extended_Pictographic}/gu)??[]).length,1,text);
   assert.doesNotMatch(plan.topic.tone,/\d/,text);
 }
 const diagnosis=conversationPlan('closing','O que conferir quando não consigo abrir o PDF A4?');
 assert.equal((catalogAnswer(diagnosis.topic).match(/\p{Extended_Pictographic}/gu)??[]).length,0,'a problem stays sober');
 const screen=conversationPlan('parameters','O que posso fazer nesta tela?');
 assert.equal((catalogAnswer(screen.topic).match(/\p{Extended_Pictographic}/gu)??[]).length,1,'screen answers are wrapped too');
});

test('R8-OBS-15: expired sessions are described as the panel actually shows them',()=>{
 const plan=conversationPlan('account','Como identifico as sessões expiradas?');
 assert.match(plan.topic.fact,/já estava aberta quando uma sessão venceu/);
 assert.match(plan.topic.fact,/ao recarregar a página, sessões vencidas deixam de ser listadas/);
 assert.doesNotMatch(plan.topic.fact,/Uma sessão vencida aparece como Expirada/);
});
