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
const openCreate=async host=>{await act(async()=>{host.querySelector('[data-support-target="parameters-add-client"]').click();await tick();});};
const reply=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});

test('client form blocks concurrent duplicate submissions',async()=>{
  const original=globalThis.fetch,calls=[]; let finish;
  globalThis.fetch=async (url,options={})=>{if(options.method==='POST'){calls.push(url);return new Promise(resolve=>{finish=()=>resolve(reply({id:'client'}));});}return reply([]);};
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  try {
    await act(async()=>{root.render(React.createElement(DialogProvider,null,React.createElement(Parameters,{shared:{clients:[],contracts:[],clientId:'',contractId:'',refreshScope:async()=>{}}})));await tick();});
    await openCreate(host);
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
    await openCreate(host);
    await act(async()=>{type(host.querySelector('#client-name'),'Outra');type(host.querySelector('#client-cnpj'),'11222333000181');});
    await act(async()=>{host.querySelector('#client-name').closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.equal(calls.length,1);
    assert.match(host.querySelector('[role="dialog"]').textContent,/Este CNPJ já está cadastrado para o cliente Aurora/);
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
    await openCreate(host);
    await act(async()=>{type(host.querySelector('#client-name'),'Cliente A');type(host.querySelector('#client-cnpj'),'11.222.333/0001-81');});
    await act(async()=>{host.querySelector('#client-name').closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await tick();});
    assert.deepEqual(calls.find(call=>call.url==='/api/clients').body,{name:'Cliente A',cnpj:'11.222.333/0001-81'});
    calls.length=0;
    await act(async()=>{root.render(React.createElement(Wizard,{shared,onClose(){},onSuccess(){}}));await tick();});
    const name=[...host.querySelectorAll('label')].find(label=>label.textContent.includes('Nome do cliente')).control;
    await act(async()=>{type(name,'Cliente B');type(host.querySelector('[name="cnpj"]'),'11222333000181');});
    for(let i=0;i<3;i++) await act(async()=>{host.querySelector('.wizard-actions .btn-primary').click();await tick();});
    assert.deepEqual(calls.find(call=>call.url==='/api/clients').body,{name:'Cliente B',cnpj:'11222333000181'});
  } finally {await act(async()=>root.unmount());host.remove();globalThis.fetch=original;}
});

test('switching the selected contract never discards what the operator already typed in a new contract', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, HTMLSelectElement: window.HTMLSelectElement, Event: window.Event, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
  const { act } = React;
  const bundle = await build({ stdin: { contents: "export { default as Screen } from './packages/web/src/modules/Parameters.jsx'; export { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; export { createRoot } from 'react-dom/client';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const host = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
  const { Screen, DialogProvider, createRoot } = host.exports;
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await tick(); }); };

  const clients = [{ id: 'c1', name: 'Cliente Um', cnpj: '11222333000181' }, { id: 'c2', name: 'Cliente Dois', cnpj: '11444777000161' }];
  const contracts = [
    { id: 't1', clientId: 'c1', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', contractType: 'VARIABLE', includedVisits: 2, retainerFeeCents: 80000, paymentTermDays: 30 },
    { id: 't2', clientId: 'c2', billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 50000, paymentTermDays: 30 }
  ];
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    const list = url.startsWith('/api/clients') ? clients
      : url.startsWith('/api/contracts') ? contracts
      : Array.isArray(url) ? [] : [];
    const result = /holidays|rates|closings|entries|equipments|notifications|trash|history/.test(url) ? [] : list;
    return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  function Harness() {
    const [clientId, setClientId] = React.useState('c1');
    const [contractId, setContractId] = React.useState('t1');
    const shared = { clients, contracts, visibleContracts: contracts, clientId, contractId, setClientId, setContractId, month: '2026-12', setMonth() {}, refreshScope() {} };
    // The contract selector lives in the app shell, so the harness switches it the same way.
    return React.createElement('div', null,
      React.createElement('button', { type: 'button', id: 'switch-contract', onClick: () => setContractId('t2') }, 'Trocar contrato'),
      React.createElement(Screen, { shared }));
  }
  try {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Harness))); });
    await settle();
    const deadline = container.querySelector('input[type=number][min="0"][step="1"]');
    assert.ok(deadline, 'the new-contract payment term field is rendered');
    // React listens to the native setter's input event; assigning .value alone does not notify it.
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setValue.call(deadline, '45'); deadline.dispatchEvent(new window.Event('input', { bubbles: true })); });
    await settle();
    const typed = container.querySelector('input[type=number][min="0"][step="1"]').value;
    assert.equal(typed, '45', 'the operator value is registered before switching');

    // Switching the active contract must not rewrite what the operator already typed.
    const switcher = container.querySelector('#switch-contract');
    assert.ok(switcher, 'the harness can switch the active contract');
    await act(async () => { switcher.click(); });
    await settle();
    const afterSwitch = container.querySelector('input[type=number][min="0"][step="1"]').value;
    assert.equal(afterSwitch, '45', 'the entered payment term survives switching the active contract');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = original;
  }
});

test('creating a contract resets the new-contract draft so the next one can be seeded again', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile('packages/web/src/modules/Parameters.jsx', 'utf8');
  const create = source.slice(source.indexOf('const createContract'), source.indexOf('const saveContract'));
  assert.match(create, /setNewContractTouched\(false\)/, 'the touched flag is cleared for the next draft');
  assert.match(create, /setNewContract\(blankContract\(\)\)/, 'the next draft starts from a blank template');
});

test('wizard identifies missing fields, refuses a trashed CNPJ before step two, then permits correction', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    assert.equal(url, '/api/clients/cnpj-check');
    const { cnpj } = JSON.parse(options.body);
    calls.push(cnpj);
    if (cnpj === '11.222.333/0001-81') return new Response(JSON.stringify({
      error: 'cnpj_already_used', message: 'Este CNPJ pertence ao cliente Sintético, que está na Lixeira.'
    }), { status: 409, headers: { 'content-type': 'application/json' } });
    return new Response(null, { status: 204 });
  };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => root.render(React.createElement(Wizard, { shared: {}, onClose() {}, onSuccess() {} })));
    const name = host.querySelectorAll('input')[0], cnpj = host.querySelector('[name="cnpj"]');
    const next = async () => act(async () => { host.querySelector('.wizard-actions .btn-primary').click(); await tick(); });
    const verifyField = (field, message) => {
      assert.equal(field.getAttribute('aria-invalid'), 'true');
      assert.match(document.getElementById(field.getAttribute('aria-describedby')).textContent, message);
      assert.equal(document.activeElement, field);
      assert.match(host.textContent, /Passo 1 de 3/);
    };
    await next(); verifyField(name, /nome do cliente/);
    await act(async () => type(name, 'Cliente sintético'));
    await next(); verifyField(cnpj, /CNPJ do cliente/);
    await act(async () => type(cnpj, '11.222.333/0001-82'));
    await next(); verifyField(cnpj, /CNPJ válido/);
    assert.deepEqual(calls, [], 'missing/invalid fields never contact the API');
    await act(async () => {
      type(name, '');
      type(cnpj, '11.222.333/0001-81');
    });
    await next(); verifyField(cnpj, /Lixeira/);
    assert.equal(name.value, '');
    assert.equal(cnpj.value, '11.222.333/0001-81');
    await act(async () => type(cnpj, '11444777000161'));
    await next(); verifyField(name, /nome do cliente/);
    await act(async () => type(name, 'Cliente sintético'));
    await next();
    assert.match(host.textContent, /Passo 2 de 3/);
    assert.deepEqual(calls, ['11.222.333/0001-81', '11444777000161', '11444777000161']);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});

test('wizard creates a fixed monthly contract with a pt-BR monthly fee', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/clients/cnpj-check') return new Response(null, { status: 204 });
    if (options.method === 'POST') calls.push({ url, body: JSON.parse(options.body) });
    if (url === '/api/clients') return reply({ id: 'client' });
    if (url === '/api/contracts') return reply({ id: 'contract' });
    return reply({ id: 'rate' });
  };
  const shared = { clients: [], contracts: [], clientId: '', contractId: '', refreshScope: async () => {}, selectScope() {}, refreshData() {} };
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  const next = async () => act(async () => { host.querySelector('.wizard-actions .btn-primary').click(); await tick(); });
  const field = label => [...host.querySelectorAll('label')].find(item => item.textContent.includes(label))?.querySelector('input,select');
  try {
    await act(async () => { root.render(React.createElement(Wizard, { shared, onClose() {}, onSuccess() {} })); await tick(); });
    await act(async () => { type(host.querySelectorAll('input')[0], 'Cliente fixo'); type(host.querySelector('[name="cnpj"]'), '11222333000181'); });
    await next();
    assert.match(host.textContent, /Passo 2 de 3/);
    // Choose retainer first, then fixed: the hidden retainer mode must not leak, and the
    // comma fee the field itself formats must pass validation.
    await act(async () => { const mode = field('Modalidade'); mode.value = 'RETAINER_WITH_INCLUDED_VISITS'; mode.dispatchEvent(new window.Event('change', { bubbles: true })); });
    await act(async () => { const typeField = field('Tipo de contrato'); typeField.value = 'FIXED_MONTHLY'; typeField.dispatchEvent(new window.Event('change', { bubbles: true })); });
    await act(async () => type(field('Mensalidade'), '1.200,00'));
    await next();
    assert.match(host.textContent, /Passo 3 de 3/, 'a pt-BR monthly fee advances the wizard');
    await next();
    const body = calls.find(call => call.url === '/api/contracts')?.body;
    assert.ok(body, 'the contract is created');
    assert.equal(body.contractType, 'FIXED_MONTHLY');
    assert.equal(body.billingMode, 'HOURLY_FROM_FIRST_VISIT');
    assert.equal(body.monthlyFeeCents, 120000);
  } finally { await act(async () => root.unmount()); host.remove(); globalThis.fetch = original; }
});
