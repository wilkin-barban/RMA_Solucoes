import {test} from 'node:test';
import assert from 'node:assert/strict';
import {controlCatalog,controlReply,guideEntry,guideOptions,interpretControlQuestion,operationalControl,panelLabels} from '../src/modules/support-controls.mjs';
import {inspectGuideTarget,resolveGuideTarget} from '../src/modules/support-assistance.mjs';

test('every authenticated module has its own operational map and navigation anchor',()=>{
 assert.equal(new Set(controlCatalog.map(item=>item.id)).size,controlCatalog.length);
 for(const module of Object.keys(panelLabels)){
   assert.ok(guideOptions(module).filter(item=>item.module===module).length>=5,module);
   assert.ok(guideEntry(module,'nav-'+module)?.global);
 }
 assert.equal(guideOptions('anonymous').length,0);
 assert.equal(operationalControl.verify_credit,undefined);
 assert.equal(operationalControl.paid,undefined);
 for(const id of Object.values(operationalControl))assert.ok(controlCatalog.some(entry=>entry.id===id&&!entry.sensitive));
});

test('natural Portuguese and Spanish resolve exact controls; operational queries keep their read-only workflow',()=>{
 const samples=[
  ['¿Dónde queda el botón para crear un contrato?','parameters','parameters-contract','locate'],
  ['¿Para qué sirve el botón Registrar feriado?','parameters','parameters-holidays','explain'],
  ['¿Cuándo uso registrar pago?','closing','closing-register-payment','explain'],
  ['¿Dónde está Limpiar filtros?','history','history-clear','locate'],
  ['¿Cómo vincular máquina ao atendimento?','entries','entries-link-machine','explain'],
  ['Onde está a opção Ativar verificação em duas etapas?','account','account-mfa','locate'],
  ['¿Dónde descargo el PDF del cierre?','equipment','closing-pdf','locate'],
  ['¿Dónde puedo crear un borrador?','overview','closing-create','locate'],
  ['¿Qué botones hay en esta pantalla?','overview',null,'list']
 ];
 for(const [query,module,id,kind] of samples){
   const answer=interpretControlQuestion(query,module);
   assert.equal(answer?.kind,kind,query);
   if(id)assert.equal(answer.entry.id,id,query);
 }
 for(const q of ['¿Qué falta este mes?','¿Por qué no puedo editar esta visita?','Haz registrar pago','¿Cuánto pagó mi cliente?','¿Dónde queda?']){
   assert.equal(interpretControlQuestion(q,'closing'),null,q);
 }
 assert.equal(interpretControlQuestion('¿Dónde queda?','closing','closing-pdf').entry.id,'closing-pdf');
});

test('does not choose unavailable, unsafe, off-module or ambiguous controls',()=>{
 const q=interpretControlQuestion('¿Dónde está Registrar pago?','closing');
 assert.equal(controlReply(q,'closing',()=>({status:'ready'})).guide,'closing-register-payment');
 assert.match(controlReply(q,'closing',()=>({status:'ready'})).answer,/extrato bancário/);
 const clients=interpretControlQuestion('¿Dónde puedo restaurar un cliente?','trash');
 assert.equal(controlReply(clients,'trash',()=>({status:'ambiguous'})).guide,undefined);
 assert.match(controlReply(clients,'trash',()=>({status:'ambiguous'})).answer,/não vou apontar/);
 const purge=interpretControlQuestion('¿Dónde puedo vaciar toda la papelera?','trash');
 assert.equal(controlReply(purge,'trash',()=>{throw Error('should not inspect');}).guide,undefined);
 const elsewhere=interpretControlQuestion('¿Dónde está Alterar senha?','closing');
 const off=controlReply(elsewhere,'closing',id=>{assert.equal(id,'nav-account');return {status:'ready'};});
 assert.match(off.answer,/Minha conta/);
 assert.equal(off.control,'nav-account');
 assert.equal(off.guide,undefined);
 assert.match(controlReply(q,'closing',()=>({status:'disabled'})).answer,/desabilitado/);
});

test('controls are bound by vetted labels, stable IDs, and visibility; duplicate rows are never guessed',()=>{
 const style={visibility:'visible',opacity:'1',pointerEvents:'auto'};
 const doc={defaultView:{getComputedStyle:()=>style}};
 const make=(text,attrs={})=>({textContent:text,ownerDocument:doc,matches:()=>false,closest:()=>null,
  getClientRects:()=>[{}],getAttribute:name=>attrs[name]??null});
 const actual=make('Limpar filtros'), imposter=make('Limpar filtros do cliente Particular');
 let controls=[actual,imposter], stable=[], global=[];
 const scope={querySelectorAll:()=>global};
 const root={dataset:{supportScreen:'history'},closest:()=>scope,querySelectorAll:q=>q.startsWith('[data-support-target')?stable:controls};
 assert.equal(resolveGuideTarget(root,'history','history-clear'),actual);
 controls=[actual,make('Limpar filtros')];
 assert.equal(inspectGuideTarget(root,'history','history-clear').status,'ambiguous');
 controls[1].getClientRects=()=>[];
 assert.equal(resolveGuideTarget(root,'history','history-clear'),actual);
 actual.disabled=true;
 assert.equal(inspectGuideTarget(root,'history','history-clear').status,'disabled');
 global=[imposter];
 assert.equal(resolveGuideTarget(root,'history','nav-account'),imposter);
 assert.equal(resolveGuideTarget(root,'parameters','parameters-contract'),null);
 stable=[actual];
 assert.equal(resolveGuideTarget(root,'history','untrusted arbitrary selector'),null);
});

test('a read-only row in focus can resolve duplicate controls; destructive ones remain ambiguous',()=>{
 const style={visibility:'visible',opacity:'1',pointerEvents:'auto'},doc={defaultView:{getComputedStyle:()=>style}};
 const fn=(active)=>({getClientRects:()=>[{}],matches:()=>false,
  closest:s=>s==='[data-support-active-row="true"]'&&active?{}:null});
 const selected=fn(true), other=fn(false);
 const root={ownerDocument:doc,dataset:{supportScreen:'entries'},querySelectorAll:()=>[selected,other]};
 assert.equal(resolveGuideTarget(root,'entries','entries-edit'),selected);
 assert.equal(inspectGuideTarget(root,'entries','entries-remove').status,'ambiguous');
});

test('common labels use actual screen availability and shared photo controls follow the screen',()=>{
 const edit=interpretControlQuestion('¿Dónde dice Editar?','parameters');
 assert.equal(controlReply(edit,'parameters',id=>({status:id==='parameters-edit-rate'?'ready':'missing'})).guide,'parameters-edit-rate');
 assert.equal(controlReply(edit,'parameters',()=>({status:'ready'})).reason,'clarify');
 const shared=interpretControlQuestion('¿Dónde está Ampliar foto?','equipment');
 assert.equal(controlReply(shared,'equipment',()=>({status:'ready'})).guide,'entries-photo');
 const blocked=interpretControlQuestion('¿Por qué no veo el botón Registrar feriado?','parameters');
 assert.match(controlReply(blocked,'parameters',()=>({status:'missing'})).answer,/Não encontrei/);
 assert.equal(interpretControlQuestion('¿Por qué no puedo editar esta visita?','entries'),null);
});

test('the guide download control resolves by its natural Portuguese name from any module',()=>{
 // Regression (mascot tutorial video, segment B.6): from Lançamentos the operator asked
 // «onde fica o botão de baixar o guia?» and the mascot answered «Não identifiquei o que você
 // quer fazer». The entry only matched its full label («Baixar guia em PDF») or Spanish aliases,
 // so the natural phrasing without «em PDF» matched nothing and fell through to the backend clarify.
 for(const [query,module,kind] of [
  ['onde fica o botão de baixar o guia?','entries','locate'],
  ['onde fica o botão para baixar o guia?','entries','locate'],
  ['como baixo o guia?','entries','explain'],
  ['onde está o guia em PDF?','entries','locate'],
  ['mostre onde fica o botão de baixar o guia','overview','locate']
 ]){
   const answer=interpretControlQuestion(query,module);
   assert.equal(answer?.entry?.id,'support-guide-pdf',query);
   assert.equal(answer.kind,kind,query);
 }
 const cross=interpretControlQuestion('onde fica o botão de baixar o guia?','entries');
 const reply=controlReply(cross,'entries',id=>({status:id==='nav-support'?'ready':'missing'}));
 assert.equal(reply.control,'nav-support');
 assert.match(reply.answer,/Suporte/);
 const here=interpretControlQuestion('onde fica o botão de baixar o guia?','support');
 assert.equal(controlReply(here,'support',()=>({status:'ready'})).guide,'support-guide-pdf');
});
