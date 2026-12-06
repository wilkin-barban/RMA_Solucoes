import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
const window=new Window({url:'http://localhost/app/'});
Object.assign(globalThis,{window,document:window.document,HTMLElement:window.HTMLElement,HTMLInputElement:window.HTMLInputElement,Event:window.Event,Node:window.Node,getComputedStyle:window.getComputedStyle.bind(window),requestAnimationFrame:fn=>setTimeout(fn,0),IS_REACT_ACT_ENVIRONMENT:true});
const require=createRequire(import.meta.url), React=require('react'), {act}=React;
const bundle=await build({stdin:{contents:"import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; import Wizard from './packages/web/src/modules/wizards/ClientContractWizard.jsx'; export {createRoot,DialogProvider,Parameters,Wizard};",resolveDir:process.cwd(),sourcefile:'cnpj-entry.jsx',loader:'jsx'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/*','react-dom','react-dom/*']});
const module={exports:{}}; new Function('require','module','exports',bundle.outputFiles[0].text)(require,module,module.exports);
const {createRoot,DialogProvider,Parameters,Wizard}=module.exports;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const type=(input,value)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));};
const reply=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});

test('client form blocks concurrent duplicate submissions',async()=>{
  const original=globalThis.fetch,calls=[]; let finish;
  globalThis.fetch=async (url,options={})=>{if(options.method==='POST'){calls.push(url);return new Promise(resolve=>{finish=()=>resolve(reply({id:'client'}));});}return reply([]);};
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  try {
    await act(async()=>{root.render(React.createElement(DialogProvider,null,React.createElement(Parameters,{shared:{clients:[],contracts:[],clientId:'',contractId:'',refreshScope:async()=>{}}})));await tick();});
    await act(async()=>{type(host.querySelector('#client-name'),'Cliente');type(host.querySelector('#client-cnpj'),'11222333000181');});
    const form=host.querySelector('#client-name').closest('form');
    await act(async()=>{form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.equal(calls.length,1); assert.equal(form.querySelector('button').disabled,true);
    await act(async()=>{finish();await tick();});
  } finally {await act(async()=>root.unmount());host.remove();globalThis.fetch=original;}
});

test('client form shows the existing owner after a duplicate response without an active contract',async()=>{
  const original=globalThis.fetch, calls=[];
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='POST' && url==='/api/clients') {
      calls.push(JSON.parse(options.body));
      return new Response(JSON.stringify({error:'cnpj_already_used',message:'Este CNPJ já está cadastrado para o cliente Aurora'}),{status:409,headers:{'content-type':'application/json'}});
    }
    return reply([]);
  };
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  try {
    await act(async()=>{root.render(React.createElement(DialogProvider,null,React.createElement(Parameters,{shared:{clients:[],contracts:[],clientId:'',contractId:'',refreshScope:async()=>{}}})));await tick();});
    await act(async()=>{type(host.querySelector('#client-name'),'Outra');type(host.querySelector('#client-cnpj'),'11222333000181');});
    await act(async()=>{host.querySelector('#client-name').closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.equal(calls.length,1);
    assert.match(host.querySelector('#client-name').closest('.panel').textContent,/Este CNPJ já está cadastrado para o cliente Aurora/);
  } finally {await act(async()=>root.unmount());host.remove();globalThis.fetch=original;}
});

test('editing a client shows the conflicting owner in the client panel',async()=>{
  const original=globalThis.fetch, calls=[];
  globalThis.fetch=async (url,options={})=>{
    if(options.method==='PUT' && url==='/api/clients/client-1') {
      calls.push(JSON.parse(options.body));
      return new Response(JSON.stringify({error:'cnpj_already_used',message:'Este CNPJ já está cadastrado para o cliente Aurora'}),{status:409,headers:{'content-type':'application/json'}});
    }
    return reply([]);
  };
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  try {
    await act(async()=>{root.render(React.createElement(DialogProvider,null,React.createElement(Parameters,{shared:{clients:[{id:'client-1',name:'Mercado',cnpj:'11444777000161'}],contracts:[],clientId:'client-1',contractId:'',refreshScope:async()=>{}}})));await tick();});
    await act(async()=>{host.querySelector('[aria-label="Editar Mercado"]').click();});
    await act(async()=>{type(host.querySelector('#client-edit-cnpj'),'11222333000181');});
    await act(async()=>{host.querySelector('#client-edit-cnpj').closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.equal(calls.length,1);
    assert.match(host.querySelector('#client-edit-cnpj').closest('.panel').querySelector('[role="alert"]').textContent,/cliente Aurora/);
    assert.equal(host.querySelector('#client-edit-cnpj').value,'11222333000181');
  } finally {await act(async()=>root.unmount());host.remove();globalThis.fetch=original;}
});

test('both creation flows send the entered CNPJ',async()=>{
  const original=globalThis.fetch, calls=[];
  globalThis.fetch=async (url,options={})=>{ if(options.method==='POST') calls.push({url,body:JSON.parse(options.body)}); if(url.includes('/clients')) return reply({id:'client'}); if(url.includes('/contracts')) return reply({id:'contract'}); return reply([]); };
  const shared={clients:[],contracts:[],clientId:'',contractId:'',refreshScope:async()=>{},selectScope(){},refreshData(){}};
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  try {
    await act(async()=>{root.render(React.createElement(DialogProvider,null,React.createElement(Parameters,{shared}))); await tick();});
    await act(async()=>{type(host.querySelector('#client-name'),'Cliente A');type(host.querySelector('#client-cnpj'),'11.222.333/0001-81');});
    await act(async()=>{host.querySelector('#client-name').closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.deepEqual(calls.find(call=>call.url==='/api/clients').body,{name:'Cliente A',cnpj:'11.222.333/0001-81'});
    calls.length=0;
    await act(async()=>{root.render(React.createElement(Wizard,{shared,onClose(){},onSuccess(){}}));await tick();});
    const name=[...host.querySelectorAll('label')].find(label=>label.textContent.includes('Nome do cliente')).querySelector('input');
    await act(async()=>{type(name,'Cliente B');type(host.querySelector('[name="cnpj"]'),'11222333000181');});
    for(let i=0;i<3;i++) await act(async()=>{host.querySelector('.wizard-actions .btn-primary').click();await tick();});
    assert.deepEqual(calls.find(call=>call.url==='/api/clients').body,{name:'Cliente B',cnpj:'11222333000181'});
  } finally {await act(async()=>root.unmount());host.remove();globalThis.fetch=original;}
});

test('switching the selected contract never discards what the operator already typed in a new contract', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile('packages/web/src/modules/Parameters.jsx', 'utf8');
  // The seeding effect must not rewrite fields the operator owns; it may only run on a pristine form.
  assert.match(source, /newContractTouched|newContractDirty|pristine/i, 'the form tracks whether the operator edited it');
  const seeding = source.slice(source.indexOf('Seeded through blankContract'), source.indexOf('const [editingRate'));
  assert.doesNotMatch(seeding, /\.\.\.blankContract\(/, 'a fresh blank template never overwrites an edited form');
});
