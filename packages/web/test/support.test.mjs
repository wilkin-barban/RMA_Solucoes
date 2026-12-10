import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(path,import.meta.url),'utf8');
test('support uses authenticated panel navigation and is independent of scope loading',async()=>{
 const app=await read('../src/App.jsx');
 assert.match(app,/id: 'support', label: 'Soporte'/);
 assert.match(app,/active === 'support' && <Support/);
 assert.ok(app.indexOf("active === 'support' && <Support")<app.indexOf('scopeLoading ? <p role="status">Carregando clientes'));
 assert.match(app,/<SupportMascot /);
 assert.match(app,/const supportIdentity = accountIdentity\(user\)\.id;/);
});
test('assistant interface provides mobile/keyboard controls and no arbitrary attachment or script inputs',async()=>{
 const view=await read('../src/modules/Support.jsx');
 assert.match(view,/Baixar guia em PDF/);
 assert.match(view,/mailto:wilkin\.barban@gmail\.com/);
 assert.match(view,/Ocultar nesta sessão/);
 assert.match(view,/Desativar para mim/);
 assert.match(view,/onContextMenu=/);
 assert.match(view,/onPointerDown=/);
 assert.match(view,/Escape/);
 assert.doesNotMatch(view,/dangerouslySetInnerHTML|type="file"/);
 const css=await read('../src/modules/support.css');
 assert.match(css,/prefers-reduced-motion/);
});

test('clicking the mascot opens one conversation panel with composer, tools and preferences',async()=>{
 const view=await read('../src/modules/Support.jsx');
 assert.match(view,/{open && <MascotChat/);
 assert.match(view,/aria-label="Respostas da mascote"/);
 assert.match(view,/Sua pergunta<textarea/);
 assert.match(view,/api\.supportConversation\(\{module,thread:thread\.current,text/);
 assert.match(view,/Opções da mascote<\/button>/);
 assert.doesNotMatch(view,/className="support-mascot-menu"/);
 assert.match(view,/key=\{context\+':'\+configEpoch\}/);
});
test('support links the portfolio home and explains unavailable provider administration',async()=>{
 const view=await read('../src/modules/Support.jsx');
 assert.match(view,/href="https:\/\/wilkinbarban\.duckdns\.org\/"/);
 assert.doesNotMatch(view,/massas-launch#contact/);
 assert.match(view,/settings\.canManage\s*\?\s*<SupportWizard/);
 assert.match(view,/Configuração do DeepSeek indisponível para esta sessão/);
});
