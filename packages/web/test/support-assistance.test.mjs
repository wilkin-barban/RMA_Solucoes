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

// R8-P5: the guide aborted the moment any `aria-modal="true"` node existed in the document, even a
// hidden one; and the appearance window (1,6 s) was shorter than a real month load, so a control that
// rendered after the fetch was reported as missing. Both are now explicit and testable.
test('a hidden aria-modal node does not block the guide, a visible one does', async () => {
  const { modalOpen, GUIDE_APPEAR_WINDOW_MS } = await import('../src/modules/support-assistance.mjs');
  const node = (rects, hidden) => ({ getClientRects: () => Array.from({ length: rects }), closest: () => (hidden ? {} : null) });
  assert.equal(modalOpen({ querySelectorAll: () => [] }), false, 'no modal at all');
  assert.equal(modalOpen({ querySelectorAll: () => [node(0, false)] }), false, 'declared but not rendered');
  assert.equal(modalOpen({ querySelectorAll: () => [node(2, true)] }), false, 'rendered but inside a hidden subtree');
  assert.equal(modalOpen({ querySelectorAll: () => [node(2, false)] }), true, 'a real, visible modal blocks');
  assert.equal(modalOpen(undefined), false, 'a missing document never blocks');
  // A month load can take longer than the old 1,6 s window; keep a real allowance and pin it.
  assert.ok(GUIDE_APPEAR_WINDOW_MS >= 4000, 'the control may appear after the data arrives');
});

test('the modal own style decides, and a displayed one blocks the guide', async () => {
  const { modalOpen } = await import('../src/modules/support-assistance.mjs');
  // A node with no layout box cannot be on screen: `display: none` is covered by rectangles, not by styles.
  const styled = (style, rects = 1) => ({ getClientRects: () => Array.from({ length: rects }), closest: () => null, parentElement: null });
  const docWith = (style, rects = 1) => ({ querySelectorAll: () => [styled(style, rects)], defaultView: { getComputedStyle: () => style } });
  assert.equal(modalOpen(docWith({ visibility: 'hidden', opacity: '1', display: 'block' })), false, 'the modal itself is hidden');
  assert.equal(modalOpen(docWith({ visibility: 'visible', opacity: '0', display: 'block' })), false, 'the modal itself is transparent');
  assert.equal(modalOpen(docWith({ visibility: 'visible', opacity: '1', display: 'none' }, 0)), false, 'not displayed means no box');
  assert.equal(modalOpen(docWith({ visibility: 'visible', opacity: '1', display: 'flex' })), true, 'a real modal blocks');
});

// R3-001 from the approved review: opacity is not inherited in the computed value, so a modal inside a
// transparent ancestor reported opacity 1 and kept blocking the guide.
test('a modal made invisible by an ancestor opacity does not block the guide', async () => {
  const { modalOpen } = await import('../src/modules/support-assistance.mjs');
  const cascading = (styles) => {
    const parent = { parentElement: null };
    const node = { getClientRects: () => [1], closest: () => null, parentElement: parent };
    return { doc: { querySelectorAll: () => [node], defaultView: { getComputedStyle: target => target === parent ? styles : { display: 'block', visibility: 'visible', opacity: '1' } } } };
  };
  assert.equal(modalOpen(cascading({ display: 'block', visibility: 'visible', opacity: '0' }).doc), false, 'transparent ancestor');
  // `visibility` is inherited but a descendant may override it: a modal that CSS keeps visible inside a
  // hidden ancestor still blocks (the second review's CRITICAL).
  assert.equal(modalOpen(cascading({ display: 'block', visibility: 'hidden', opacity: '1' }).doc), true, 'the modal itself stays visible and blocks');
  assert.equal(modalOpen({ querySelectorAll: () => [{ getClientRects: () => [1], closest: () => null, parentElement: null }], defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'hidden', opacity: '1' }) } }), false, 'the modal itself hidden');
  assert.equal(modalOpen(cascading({ display: 'block', visibility: 'visible', opacity: '1' }).doc), true, 'a visible ancestor keeps the modal real');
});

test('tutorial resolution points at the first row control and at disabled controls',()=>{
  const mk=()=>({disabled:false,closest:()=>null,matches:()=>false,getClientRects:()=>[{}],
    getBoundingClientRect:()=>({left:10,right:200,top:20,bottom:80}),contains:()=>false});
  const first=mk(), second=mk();
  const root={dataset:{supportScreen:'entries'},
    querySelectorAll:()=>[first,second],
    ownerDocument:{elementFromPoint:()=>first,elementsFromPoint:()=>[first],
      documentElement:{clientWidth:300,clientHeight:200},
      defaultView:{getComputedStyle:()=>({visibility:'visible',pointerEvents:'auto',opacity:'1'})}}};
  assert.equal(resolveGuideTarget(root,'entries','entries-edit',true),null,'chat guide stays strict on ambiguity');
  assert.equal(resolveGuideTarget(root,'entries','entries-edit',true,null,{allowFirst:true}),first);
  first.disabled=true;
  assert.equal(resolveGuideTarget(root,'entries','entries-edit',true,null,{allowFirst:true}),null);
  assert.equal(resolveGuideTarget(root,'entries','entries-edit',true,null,{allowFirst:true,allowDisabled:true}),first,
    'a disabled control is still explained by pointing at it');
  // The tutorial panel covering the target centre must not cancel pointing.
  const panel={closest:sel=>sel.includes('support-tutorial')?{}:null,contains:()=>false};
  root.ownerDocument.elementsFromPoint=()=>[panel,first];
  assert.equal(resolveGuideTarget(root,'entries','entries-edit',true,null,{allowFirst:true,allowDisabled:true}),first);
});
