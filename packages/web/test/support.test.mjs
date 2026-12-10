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

test('the anchored conversation has its composer and no toolbox or preferences',async()=>{
 const view=await read('../src/modules/Support.jsx');
 const chat=view.slice(view.indexOf('function MascotChat('),view.indexOf('function MascotPreferences('));
 assert.match(view,/{open && <MascotChat/);
 assert.match(view,/key=\{context\+':'\+configEpoch\}/);
 assert.match(chat,/chatPlacement\(anchor,viewport\)/);
 assert.match(chat,/aria-label="Respostas da mascote"/);
 assert.match(chat,/Sua pergunta<\/label><textarea id="support-question-input"/);
 assert.match(chat,/api\.supportConversation\(\{module,thread:thread\.current,text/);
 assert.doesNotMatch(chat,/Radar de pendências|Opções da mascote|Diagnóstico|supportChat\(|onHide|onDisable/);
 assert.match(view,/<MascotPreferences \{\.\.\.tools\}/);
 assert.match(view,/<MascotTools key=\{tools\.module\}/);
});
test('support links the portfolio home and explains unavailable provider administration',async()=>{
 const view=await read('../src/modules/Support.jsx');
 assert.match(view,/href="https:\/\/wilkinbarban\.duckdns\.org\/"/);
 assert.doesNotMatch(view,/massas-launch#contact/);
 assert.match(view,/settings\.canManage\s*\?\s*<SupportWizard/);
 assert.match(view,/Configuração do DeepSeek indisponível para esta sessão/);
});
