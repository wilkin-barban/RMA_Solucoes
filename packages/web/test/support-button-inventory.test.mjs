import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import ts from 'typescript';
import {controlCatalog,controlReply,interpretControlQuestion,panelLabels} from '../src/modules/support-controls.mjs';
import {inspectGuideTarget} from '../src/modules/support-assistance.mjs';

const sourceRoot=new URL('../src/',import.meta.url);
const catalog=new Map(controlCatalog.map(entry=>[entry.id,entry]));
function ids(initializer,file){
  if(ts.isStringLiteral(initializer))return [initializer.text];
  const expr=initializer.expression;
  assert.ok(expr,'a binding must contain a static ID or known alternatives');
  const raw=expr.getText(file);
  if(raw==="'nav-'+id")return Object.keys(panelLabels).map(module=>'nav-'+module);
  if(raw==="'overview-'+id+'-wizard'")return ['client','entry','closing'].map(id=>'overview-'+id+'-wizard');
  if(raw.startsWith("'equipment-filter-'+")){
    // The expression must bound data-derived categories to these exact choices.
    assert.match(raw,/\['all','flow','fria','other'\]\.includes\(option\.value\)\?option\.value:'existing'/);
    return ['all','flow','fria','other','existing'].map(id=>'equipment-filter-'+id);
  }
  function read(n){
    if(ts.isStringLiteral(n))return [n.text];
    if(ts.isConditionalExpression(n))return [...read(n.whenTrue),...read(n.whenFalse)];
    assert.fail('unbounded guide ID: '+n.getText(file));
  }
  return [...new Set(read(expr))];
}

const definitions=[];
for(const path of readdirSync(sourceRoot,{recursive:true}).filter(path=>path.endsWith('.jsx')).sort()){
 const file=ts.createSourceFile(path,readFileSync(new URL(path,sourceRoot),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX);
 function visit(n){
   if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n)){
     const op=n.openingElement??n,tag=op.tagName.getText(file);
     const attrs=new Map(op.attributes.properties.filter(ts.isJsxAttribute).map(a=>[a.name.getText(file),a.initializer]));
     if(['button','a','summary'].includes(tag)||attrs.get('role')?.getText(file)==='"button"'){
       const target=attrs.get('data-support-target'), explain=attrs.get('data-support-explain');
       const source=path+':'+(file.getLineAndCharacterOfPosition(op.getStart(file)).line+1);
       definitions.push({source,target:Boolean(target),explain:Boolean(explain),ids:target||explain?ids(target??explain,file):[]});
     }
   }
   ts.forEachChild(n,visit);
 }
 visit(file);
}

test('every button, anchor and summary in the React panel is explicitly classified',()=>{
 assert.ok(definitions.length>=151);
 for(const d of definitions){
   assert.notEqual(d.target,d.explain,d.source);
   for(const id of d.ids){
     assert.ok(catalog.has(id),d.source+': unknown '+id);
     if(d.target)assert.ok(!catalog.get(id).explainOnly,d.source+': target is explanation-only '+id);
   }
 }
});

test('every registered authored button has an answer, and every pointable one resolves to its own node',()=>{
 for(const {source,target,ids} of definitions){
   for(const id of ids){
     const e=catalog.get(id),module=e.module==='*'?'overview':e.module;
     const style={visibility:'visible',opacity:'1',pointerEvents:'auto'};
     const doc={defaultView:{getComputedStyle:()=>style}};
     const button={ownerDocument:doc,closest:()=>null,matches:()=>false,getClientRects:()=>[{}]};
     const query=q=>q==='[data-support-target="'+id+'"]'&&target?[button]:[];
     const root={dataset:{supportScreen:module},ownerDocument:doc,querySelectorAll:query,
       closest:()=>({ownerDocument:doc,querySelectorAll:query})};
     const result=inspectGuideTarget(root,module,id);
     assert.equal(result.status,target?'ready':'missing',source+': '+id);
     if(target)assert.equal(result.node,button,id);
     const q=interpretControlQuestion('¿Para qué sirve '+e.label+'?',module);
     assert.equal(q?.entry?.id,id,source+': name '+e.label);
     const reply=controlReply(q,module,()=>result);
     assert.match(reply.answer,/\S.{10}/,id);
     if(!target)assert.equal(reply.guide,undefined,id);
   }
 }
});
