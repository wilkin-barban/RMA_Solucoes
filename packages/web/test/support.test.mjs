import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const bundle = await build({
 stdin: { contents: "import {createRoot} from 'react-dom/client'; import Support from './packages/web/src/modules/Support.jsx'; export {createRoot, Support};", resolveDir: process.cwd(), sourcefile: 'support-test.jsx', loader: 'jsx' },
 bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, Support } = host.exports;
async function renderSupport(settings) {
 const container = document.createElement('div'); document.body.append(container);
 const root = createRoot(container);
 await React.act(async () => root.render(React.createElement(Support, { userId:'test-user', preference:true, onToggle:()=>{}, settings, onConfigChanged:()=>{} })));
 return { container, root };
}
const read = path => readFile(new URL(path,import.meta.url),'utf8');
test('assistant interface offers the guide, the contact and no arbitrary attachment or script inputs',async()=>{
 // The rendered surface, not its source: the guide button, the technical contact and the absence of a
 // file input or injected HTML are what an operator meets.
 const available=await renderSupport({canManage:false,configured:true,enabled:true});
 try {
  const text=available.container.textContent;
  assert.match(text,/Baixar guia em PDF/);
  const contact=[...available.container.querySelectorAll('a[href^="mailto:"]')].map(a=>a.getAttribute('href'));
  assert.deepEqual(contact,['mailto:wilkin.barban@gmail.com']);
  assert.equal(available.container.querySelector('input[type="file"]'),null,'no free file upload');
  assert.doesNotMatch(text,/Ocultar nesta sessão|Desativar para mim|Ferramentas da mascote|Opções da mascote/);
 } finally { await React.act(async()=>available.root.unmount()); available.container.remove(); }
 // R8-H02: the mascot switch/name are local preferences, enabled with or without AI.
 const ready=await renderSupport({canManage:true,configured:true,enabled:true});
 try {
  const toggle=ready.container.querySelector('input[type="checkbox"][role="switch"]');
  assert.ok(toggle,'the mascot switch exists');
  assert.equal(toggle.checked,true);
  assert.equal(toggle.closest('fieldset')?.disabled,false);
 } finally { await React.act(async()=>ready.root.unmount()); ready.container.remove(); }
 const blocked=await renderSupport({canManage:true,configured:false,enabled:false});
 try {
  const fieldset=blocked.container.querySelector('fieldset');
  assert.equal(fieldset?.disabled,false,'without a configured provider the local controls stay enabled (R8-H02)');
  assert.match(blocked.container.textContent,/guia local estão disponíveis/);
 } finally { await React.act(async()=>blocked.root.unmount()); blocked.container.remove(); }
 const view=await read('../src/modules/Support.jsx');
 // Events and reduced motion are exercised on the real surfaces instead: support-chat.test.mjs drives
 // the launcher gestures and the e2e suite proves that reduced motion stops the idle animation.
 assert.doesNotMatch(view,/dangerouslySetInnerHTML/);
});

test('the mascot surface still exposes no toolbox or preferences',async()=>{
 const view=await read('../src/modules/Support.jsx');
 // The conversation itself is exercised through its rendered behaviour in support-chat.test.mjs;
 // only the absence of a deleted toolbox keeps a source-level guard.
 assert.doesNotMatch(view,/MascotTools|Tela de referência/);
});
test('support links the portfolio home and explains unavailable provider administration',async()=>{
 const {container,root}=await renderSupport({canManage:false,configured:false,enabled:false});
 try {
  assert.equal(container.querySelector('[data-support-target="support-portfolio"]')?.getAttribute('href'),'https://wilkinbarban.duckdns.org/');
  assert.match(container.textContent,/Configuração do DeepSeek indisponível para esta sessão/);
  assert.equal(container.querySelector('#support-config-title'),null);
 } finally { await React.act(async()=>root.unmount()); container.remove(); }
 const admin=await renderSupport({canManage:true,configured:false,enabled:false});
 try {
  assert.match(admin.container.querySelector('#support-config-title')?.textContent ?? '',/Configurar DeepSeek/);
  assert.doesNotMatch(admin.container.textContent,/Configuração do DeepSeek indisponível para esta sessão/);
 } finally { await React.act(async()=>admin.root.unmount()); admin.container.remove(); }
});

test('R8-H02: mascot settings stay available without DeepSeek; only free mode needs AI',async()=>{
 const unavailable=await renderSupport({canManage:false,configured:true,enabled:false});
 try { assert.equal(unavailable.container.querySelector('[role="switch"]').checked,true); assert.equal(unavailable.container.querySelector('fieldset').disabled,false); }
 finally { await React.act(async()=>unavailable.root.unmount()); unavailable.container.remove(); }
 const available=await renderSupport({canManage:false,configured:true,enabled:true});
 try { assert.equal(available.container.querySelector('[role="switch"]').checked,true); assert.equal(available.container.querySelector('fieldset').disabled,false); }
 finally { await React.act(async()=>available.root.unmount()); available.container.remove(); }
 const {mascotIsAvailable,aiIsAvailable}=await import('../src/modules/support-identity.mjs');
 for(const row of [null,{}, {configured:false,enabled:true},{configured:true,enabled:false},{configured:true,enabled:true}]) assert.equal(mascotIsAvailable(row),true,'local mascot always available');
 for(const row of [null,{}, {configured:false,enabled:true},{configured:true,enabled:false}]) assert.equal(aiIsAvailable(row),false);
 assert.equal(aiIsAvailable({configured:true,enabled:true}),true);
});

test('DeepSeek probe results stay distinct and both proofs are required',async()=>{
 // The wizard's rendered flow is exercised in support-chat.test.mjs; here the pure result mapping
 // stays pinned on its own.
 const {probeResult,allProbesVerified}=await import('../src/modules/support-probes.mjs');
 const text=probeResult('text',{verified:true,kind:'text',answer:'OK'});
 assert.deepEqual(text,{status:'success',answer:'OK'});
 const vision=probeResult('vision',{verified:true,kind:'text',answer:'untrusted'});
 assert.deepEqual(vision,{status:'error',answer:null});
 assert.equal(allProbesVerified({text,vision}),false);
 assert.equal(allProbesVerified({text,vision:probeResult('vision',{verified:true,kind:'vision',answer:'AZUL'})}),true);
});

test('transcript labels verified answer provenance',async()=>{
 const {conversationOrigin}=await import('../src/modules/support-chat-origin.mjs');
 assert.equal(conversationOrigin('model'),'DeepSeek');
 assert.equal(conversationOrigin('panel'),'Consulta do painel');
 assert.equal(conversationOrigin('local'),'Guia local');
 assert.equal(conversationOrigin('untrusted'),null);
});
