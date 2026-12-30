import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { api } from '../src/api.js';

async function component(path) {
  const output = await build({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/*']});
  const module={exports:{}}; new Function('require','module','exports',output.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports); return module.exports.default;
}

test('client API sends CNPJ and keeps legacy name-only updates unchanged', async () => {
  const calls=[]; const original=globalThis.fetch;
  globalThis.fetch=async (url,options) => { calls.push({url,...options}); return new Response('{}',{status:200,headers:{'content-type':'application/json'}}); };
  try {
    await api.createClient('Cliente','11.222.333/0001-81');
    assert.deepEqual(JSON.parse(calls[0].body),{name:'Cliente',cnpj:'11.222.333/0001-81'});
    await api.updateClient('c','Nome'); assert.deepEqual(JSON.parse(calls[1].body),{name:'Nome'});
  } finally { globalThis.fetch=original; }
});

test('both client creation forms expose an accessible CNPJ field', async () => {
  const Parameters=await component('packages/web/src/modules/Parameters.jsx');
  const Dialog=await component('packages/web/src/modules/parameters/ClientCreateDialog.jsx');
  const Wizard=await component('packages/web/src/modules/wizards/ClientContractWizard.jsx');
  const panel=renderToStaticMarkup(React.createElement(Parameters,{shared:{clients:[],contracts:[],clientId:'',contractId:'',refreshScope(){}}}));
  const dialog=renderToStaticMarkup(React.createElement(Dialog,{name:'',cnpj:'',endereco:'',whatsapp:'',onNameChange(){},onCnpjChange(){},onEnderecoChange(){},onWhatsappChange(){},onCreate(){},onClose(){}}));
  const wizard=renderToStaticMarkup(React.createElement(Wizard,{shared:{},onClose(){},onSuccess(){}}));
  assert.match(panel, /data-support-target="parameters-add-client"[^>]*type="button">Criar cliente\s*<\/button>/);
  assert.doesNotMatch(panel, /id="client-cnpj"/, 'the inline creation fields no longer sit in the Clients card');
  assert.match(dialog, /CNPJ/); assert.match(dialog, /id="client-cnpj"[^>]*required/);
  assert.match(wizard, /CNPJ/); assert.match(wizard, /name="cnpj"/);
});
