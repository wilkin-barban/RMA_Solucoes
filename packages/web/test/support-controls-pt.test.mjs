import {test} from 'node:test';
import assert from 'node:assert/strict';
import {controlCatalog,interpretControlQuestion} from '../src/modules/support-controls.mjs';

// Batería de portugués natural de la mascota (verificación del 20/12/2026, sobre
// una idea de Wilkin: el cliente que usa Central Noturna no sabe español y a la
// mascota se le preguntará siempre en portugués). La batería completa suma 464
// preguntas: estas 404 de etiqueta generadas desde el propio catálogo y las 43
// naturales de abajo viven aquí; las 17 conversacionales y la guarda de
// privacidad viven en packages/backend/test/support-conversation-pt.test.mjs.
// Antes de esta corrección: etiqueta 402/404 reales, natural 2 localizadas por
// el frontal de 43 y conversacional con saludos y ayuda en «Não identifiquei».
// Si un control nuevo entra en el catálogo, esta batería lo cubre sola: una
// capacidad sin nombre portugués reconocible rompe la suite, no al operador.

test('batería de etiqueta: cada control se localiza por su nombre en portugués',()=>{
 for(const entry of controlCatalog){
   const module=entry.module==='*'?'overview':entry.module;
   for(const text of [`onde fica o botão ${entry.label}?`,`para que serve a opção ${entry.label}?`]){
     const answer=interpretControlQuestion(text,module);
     if(entry.id==='trash-restore'){
       // «Restaurar» a secas es ambiguo por diseño: hay un Restaurar por sección
       // y la mascota pide elegir cliente o contrato en vez de adivinar.
       assert.equal(answer?.kind,'choose',text);
       assert.deepEqual(answer.entries.map(e=>e.id),['trash-restore-client','trash-restore-contract'],text);
       continue;
     }
     assert.equal(answer?.entry?.id,entry.id,`${text} (desde ${module})`);
   }
 }
});

// Preguntas tal como las formula un operador brasileño: «quero + infinitivo»,
// sinónimos y formas conjugadas. `frontal` es el control que debe localizar la
// capa de controles; cuando la respuesta correcta es un tema del backend, la
// expectativa es que el frontal NO secuestre la pregunta con un control errado
// (null o, si acierta, el control indicado).
const natural=[
 ['entries','quero salvar a visita','entries-save'],
 ['account','quero trocar minha senha','account-password'],
 ['overview','quero baixar o guia em pdf','support-guide-pdf'],
 ['support','onde está o guia?','support-guide-pdf'],
 ['overview','quero abrir o módulo de lançamentos','nav-entries'],
 ['parameters','onde troco o cliente que estou vendo?','scope-client'],
 ['entries','onde mudo o mês?','scope-month'],
 ['trash','quero esvaziar a lixeira toda','trash-purge-all'],
 ['account','como ativo a verificação em duas etapas?','account-mfa'],
 ['parameters','onde cadastro um cliente novo?','parameters-add-client'],
 ['equipment','onde edito um equipamento?','equipment-edit'],
 ['overview','onde vejo os fechamentos antigos?','overview-history'],
 ['support','como escondo a mascote?','support-mascot-toggle'],
 ['support','como mudo o nome da mascote?','support-name'],
 ['support','onde configuro a chave do deepseek?','support-config'],
 ['support','quero baixar o aplicativo android','support-android-download'],
 ['equipment','como vejo o histórico de uma máquina?','equipment-history'],
 ['closing','como marco o fechamento como faturado?','closing-bill'],
 ['closing','como crio o rascunho?','closing-create'],
 ['support','como falo com o suporte técnico?','support-contact'],
 ['entries','quero registrar um atendimento','entries-save'],
 ['parameters','como cadastro um feriado?','parameters-holidays'],
 ['closing','onde fica o pdf do fechamento?','closing-pdf'],
 ['entries','como anexo uma foto na visita?',null],
 ['account','onde vejo minhas sessões abertas?',null],
 ['parameters','como crio um contrato novo?','parameters-contract'],
 ['overview','quero cadastrar um cliente','parameters-add-client'],
 ['entries','como edito uma visita?','entries-edit'],
 ['closing','como registro o pagamento?','closing-register-payment'],
 ['trash','como recupero um cliente apagado?','trash-restore-client'],
 ['parameters','onde ficam as tarifas do contrato?',null],
 ['history','como filtro os fechamentos por cliente?',null],
 ['support','quero falar com o suporte','support-contact'],
 ['account','como gero novos códigos de recuperação?','account-recovery'],
 ['entries','quero adicionar uma peça','entries-add-part'],
 ['equipment','como adiciono uma máquina nova?','equipment-add'],
 ['overview','onde vejo como o total foi calculado?','overview-calculation'],
 ['closing','como envio o fechamento para conferência?','closing-review'],
 ['parameters','onde mudo a tarifa do contrato?','parameters-new-rate'],
 ['support','como desativo a ia?','support-ai-off'],
 ['entries','quero sair da conta','global-logout'],
 ['entries','onde vejo as peças da visita?','entries-parts'],
 ['history','quero baixar o pdf de um fechamento antigo','history-pdf']
];

test('batería natural: el portugués del operador localiza su control',()=>{
 for(const [module,text,expected] of natural){
   const answer=interpretControlQuestion(text,module);
   if(expected){
     assert.equal(answer?.entry?.id,expected,`${text} (desde ${module})`);
   }else{
     assert.ok(answer===null||answer?.entry===undefined||['entries-upload-photo','account-session','parameters-rates','history-filters'].includes(answer?.entry?.id),
       `${text} (desde ${module}) no debe secuestrarse con un control errado: ${answer?.entry?.id??answer?.kind}`);
   }
 }
});

test('la navegación no secuestra la pregunta del módulo actual',()=>{
 // Los cuatro secuestros reales de la verificación: la etiqueta del menú
 // («Fechamento», «Histórico», «Suporte») puntuaba por encima del control
 // concreto que el operador pedía desde ese mismo módulo o con uno cerca.
 for(const [module,text,expected] of [
  ['equipment','como vejo o histórico de uma máquina?','equipment-history'],
  ['closing','como marco o fechamento como faturado?','closing-bill'],
  ['closing','onde fica o pdf do fechamento?','closing-pdf'],
  ['support','como falo com o suporte técnico?','support-contact']
 ])assert.equal(interpretControlQuestion(text,module)?.entry?.id,expected,text);
 // Y la navegación sigue ganando cuando es lo que se pide:
 assert.equal(interpretControlQuestion('quero abrir o módulo de lançamentos','overview')?.entry?.id,'nav-entries');
 assert.equal(interpretControlQuestion('onde fica o suporte?','entries')?.entry?.id,'nav-support');
});
