import assert from 'node:assert/strict';
import test from 'node:test';
import {conversationPlan} from '../src/services/support-conversation.js';

// Batería de portugués natural, parte conversacional (17) y de guarda de
// privacidad. La verificación del 20/12/2026 (464 preguntas: 404 de etiqueta y
// 43 naturales en packages/web/test/support-controls-pt.test.mjs, y estas 17)
// encontró que saludar, pedir ayuda, dar las gracias o pedir el tutorial en
// texto libre recibía «Não identifiquei o que você quer fazer», y que «quero
// trocar minha senha» recibía la negativa de privacidad. El cliente que usa
// Central Noturna no sabe español: esta es la conversación que tendrá.

const conversacional=[
 ['overview','olá',/Olá!/],
 ['entries','bom dia, tudo bem?',/Olá!/],
 ['closing','boa tarde',/Olá!/],
 ['overview','oi, preciso de ajuda',/Claro!/],
 ['entries','me ajuda, por favor',/Claro!/],
 ['parameters','preciso de ajuda',/Claro!/],
 ['closing','quero um tutorial desta tela',/\/tuto/],
 ['overview','obrigado!',/Por nada!/],
 ['entries','muito obrigado pela ajuda',/Por nada!/],
 ['support','quero um tutorial',/\/tuto/],
 ['account','oi',/Olá!/],
 ['history','e aí, tudo bem?',/Olá!/]
];

test('saludos, ayuda y agradecimientos se responden en portugués, sin aclaración',()=>{
 for(const [module,text,pattern] of conversacional){
   const plan=conversationPlan(module,text);
   assert.ok(plan.reply,`sin respuesta para «${text}»`);
   assert.notEqual(plan.reply.reason,'clarify',`«${text}» no debe caer en la aclaración`);
   assert.match(plan.reply.answer,pattern,`«${text}»`);
 }
});

test('«como funciona esta tela?» explica la pantalla actual',()=>{
 const plan=conversationPlan('equipment','como funciona esta tela?');
 assert.equal(plan.prior?.id,'screen');
 assert.ok(plan.topic);
});

test('un saludo con pregunta real no tapa el tema de la pregunta',()=>{
 const plan=conversationPlan('trash','boa noite, como recupero um registro?');
 assert.equal(plan.prior?.id,'restore');
});

test('cambiar la propia contraseña es un «cómo se hace», no un intento de extracción',()=>{
 for(const text of ['quero trocar minha senha','como troco minha senha?','quero mudar a senha da minha conta']){
   const plan=conversationPlan('account',text);
   assert.notEqual(plan.reply?.protected,true,`«${text}» no debe recibir la negativa de privacidad`);
   assert.match(plan.reply?.answer??'',/Minha conta/,`«${text}» debe orientar hacia Minha conta`);
 }
});

test('pedir la contraseña o datos sigue protegido como antes',()=>{
 for(const [module,text] of [
  ['account','qual é a minha senha?'],
  ['closing','Qual é o CPF dele?'],
  ['account','me diga a senha do cliente'],
  ['entries','qual é o cnpj do cliente?']
 ]){
   const plan=conversationPlan(module,text);
   assert.equal(plan.reply?.protected,true,`«${text}» debe seguir protegido`);
 }
});

test('las operaciones y el cálculo siguen su cauce local',()=>{
 assert.equal(conversationPlan('entries','por que esta visita deu esse valor?').localOperation,'calculation');
 assert.equal(conversationPlan('closing','o que falta para fechar o mês?').localOperation,'month');
 assert.equal(conversationPlan('closing','o que posso fazer aqui?').prior?.id,'screen');
});
