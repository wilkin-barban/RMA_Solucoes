import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGuideTarget, guideOptions, issueCode, diagnosticReport, createRadarGate } from '../src/modules/support-assistance.mjs';

test('guide never highlights absent, ambiguous, disabled, obscured or wrong-module controls',()=>{
 const target={disabled:false, closest:()=>null, matches:()=>false,getClientRects:()=>[{}], getBoundingClientRect:()=>({left:10,right:200,top:20,bottom:80}), contains:()=>false};
 let nodes=[target], top=target;
 const root={dataset:{supportScreen:'closing'},querySelectorAll:()=>nodes,ownerDocument:{elementFromPoint:()=>top,documentElement:{clientWidth:300,clientHeight:200},defaultView:{getComputedStyle:()=>({visibility:'visible',pointerEvents:'auto',opacity:'1'})}}};
 assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true),target);
 assert.equal(resolveGuideTarget(root,'entries','closing-pdf',true),null);
 assert.equal(resolveGuideTarget(root,'closing','arbitrary',true),null);
 assert.equal(resolveGuideTarget(root,'closing','closing-create',true),target);
 target.disabled=true;assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true),null);target.disabled=false;
 top={};assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true),null);top=target;
 const self={};const mascot={contains:item=>item===self};
 root.ownerDocument.elementsFromPoint=()=>[self,target];
 assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true,mascot),target);
 root.ownerDocument.elementsFromPoint=()=>[self,{},target];
 assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true,mascot),null);
 nodes=[target,target];assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true),null);nodes=[];
 assert.equal(resolveGuideTarget(root,'closing','closing-pdf',true),null);
 assert.deepEqual(guideOptions('closing').filter(g=>g.module==='closing').slice(0,3).map(g=>g.id),['closing-pdf','closing-create','closing-review']);
});
test('diagnostic derives fixed codes and report contains no raw exception or payload',()=>{
 assert.equal(issueCode('pdf',{status:401,payload:{secret:'sensitive'}}),'session');
 assert.equal(issueCode('photo',{status:415}),'format');
 assert.equal(issueCode('photo',{status:413}),'size');
 assert.equal(issueCode('pdf',{status:502}),'service');
 assert.equal(issueCode('photo',new TypeError('private URL')),'connection');
 assert.equal(issueCode('photo',{status:400,message:'sensitive'}),'unconfirmed');
 assert.equal(issueCode('photo',{status:503,payload:{error:'session_unconfirmed'}}),'session_check');
 assert.equal(issueCode('photo',{status:409,payload:{error:'closing_closed'}}),'month_locked');
 const report=diagnosticReport({kind:'photo',code:'size',at:Date.UTC(2026,11,10,12),module:'entries',payload:{name:'sensitive'}});
 assert.match(report,/Lançamentos.*\n.*09:00.*\n.*PHOTO-SIZE/);
 assert.doesNotMatch(report,/sensitive/);
 assert.equal(diagnosticReport({kind:'secret',code:'size',at:1,module:'entries'}),null);
});
test('radar avoids repeat, but can alert again for a new pending state',()=>{
 const gate=createRadarGate(45);
 assert.equal(gate.offer(['a'],100),true);
 assert.equal(gate.offer(['a'],150),false);
 assert.equal(gate.offer(['b','a'],151),true);
 assert.equal(gate.offer(['a','b'],200),false);
 assert.equal(gate.offer(['c'],201),true);
 assert.equal(gate.offer(['d'],202),false);
 assert.equal(gate.offer(['d'],250),true);
});
