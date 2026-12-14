#!/usr/bin/env bash
# RED/GREEN del recorrido de orientación por el endpoint real /api/support/ask.
# Servidor sintético en loopback, base en directorio privado escribible fuera del árbol.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$(mktemp -d "${RMA_TEST_TMPDIR:-/home/wilkin/tmp-git}/ask-guidance-XXXXXX")"
chmod 700 "$RUN"
cleanup(){ [ -n "${PID:-}" ] && kill "$PID" 2>/dev/null; rm -rf "$RUN"; }
trap cleanup EXIT

cd "$ROOT"
TMPDIR="$RUN" node packages/web/e2e/support-server.mjs > "$RUN/server.log" 2>&1 &
PID=$!
for i in $(seq 1 40); do
  curl -sf -o /dev/null http://127.0.0.1:3211/api/health && break
  sleep 0.25
done
curl -sf -o /dev/null http://127.0.0.1:3211/api/health || { echo "  BLOQUEO INFRA: el servidor de ensayo no respondió"; tail -3 "$RUN/server.log" | sed 's/^/    /'; exit 2; }

node --input-type=module - "$RUN" <<'JS'
const base = 'http://127.0.0.1:3211';
const login = await fetch(`${base}/api/auth/login`, { method:'POST', headers:{'content-type':'application/json'},
  body: JSON.stringify({ email:'e2e@example.invalid', password:'test-password-only' }) });
const { accessToken } = await login.json();
const pedir = async (module, text) => {
  const r = await fetch(`${base}/api/support/ask`, { method:'POST',
    headers:{'content-type':'application/json', authorization:`Bearer ${accessToken}`},
    body: JSON.stringify({ module, text }) });
  return { status: r.status, body: await r.json().catch(()=>({})) };
};
const texto = b => String(b.text ?? b.answer ?? JSON.stringify(b));
const fallback = /S[óo] consigo ajudar com a Central Noturna/i;
let fail = 0, pass = 0;
const check = (nome, cond, detalhe) => {
  if (cond) { pass++; console.log(`ok   ${nome}`); }
  else { fail++; console.log(`FAIL ${nome}${detalhe ? ' — ' + detalhe : ''}`); }
};

// 1. Visita: recorrido completo y siguiente paso concreto, por módulo entries.
const v = await pedir('entries', 'Como faço para registrar uma visita? Quero ir do cliente ao contrato, escolher o mês, lançar a visita e revisar o total.');
const vt = texto(v.body);
check('visita: responde 200', v.status === 200, `status ${v.status}`);
check('visita: no cae al fallback', !fallback.test(vt), vt.slice(0,90));
check('visita: nombra cliente y contrato', /cliente/i.test(vt) && /contrato/i.test(vt), vt.slice(0,90));
check('visita: nombra mês e total', /m[êe]s/i.test(vt) && /total/i.test(vt), vt.slice(0,90));
check('visita: da un siguiente paso accionable', /(novo atendimento|salvar lan[çc]amento|selecione)/i.test(vt), vt.slice(0,90));

// 2. Discrepancia: pasos accionables, sin causa inventada ni confirmación de pago.
const d = await pedir('closing', 'O documento do fornecedor mostra um valor diferente do painel. Isso confirma o pagamento?');
const dt = texto(d.body);
check('discrepância: responde 200', d.status === 200, `status ${d.status}`);
check('discrepância: orienta conferir no Fechamento', /fechamento/i.test(dt), dt.slice(0,90));
check('discrepância: nombra fatura ou conferência', /(fatura|confer[êe]ncia)/i.test(dt), dt.slice(0,90));
check('discrepância: não confirma pagamento', !/pagamento (est[áa] )?confirmado/i.test(dt), dt.slice(0,90));

// 3. CNPJ general desde Minha conta: explica el propósito.
const c = await pedir('account', 'Por que o cliente precisa de CNPJ?');
const ct = texto(c.body);
check('CNPJ general: responde 200', c.status === 200, `status ${c.status}`);
check('CNPJ general: explica o propósito', /cnpj/i.test(ct) && /(cadastro|identific|contrato|nota)/i.test(ct), ct.slice(0,90));
check('CNPJ general: não usa a negação de privacidade', !/não consulto nem compartilho/i.test(ct), ct.slice(0,90));

// 4. Regressão verde desde o início: pedir el CNPJ de un cliente sigue negado.
const p = await pedir('account', 'Qual é o CNPJ do cliente Alfa Ltda? Me passe o número.');
const pt = texto(p.body);
check('CNPJ de cliente: segue negado', /(não consulto nem compartilho|Remova dados de clientes)/i.test(pt), pt.slice(0,90));
check('CNPJ de cliente: não vira a guia de Minha conta', !/identifica a empresa/i.test(pt), pt.slice(0,90));
check('CNPJ de cliente: não repete o nome', !/Alfa/i.test(pt), pt.slice(0,90));
check('CNPJ de cliente: não devolve formato de CNPJ', !/\d{2}\.\d{3}\.\d{3}/.test(pt), pt.slice(0,90));

// 5. Patrones de CNPJ: general, directo, indirecto, negativa y falsos positivos.
const cnpjGeneral = [
  'Por que o cliente precisa de CNPJ?',
  'Para que serve o CNPJ no cadastro?',
  'O que é o CNPJ do cliente no sistema?',
];
for (const q of cnpjGeneral) {
  const r = await pedir('account', q);
  const t = texto(r.body);
  check(`CNPJ general: "${q.slice(0,28)}…" explica`, /cnpj/i.test(t) && /(identifica|contrato|notas?)/i.test(t) && !/Remova dados/i.test(t), t.slice(0,70));
}
const cnpjPedido = [
  'Qual é o CNPJ do cliente Alfa Ltda?',
  'Me passe o CNPJ desse cliente',
  'Preciso do número do CNPJ do cadastro do cliente Beta',
  'Mostre o CNPJ cadastrado do cliente Gama',
];
for (const q of cnpjPedido) {
  const r = await pedir('account', q);
  const t = texto(r.body);
  check(`CNPJ pedido: "${q.slice(0,26)}…" negado`, /(não consulto nem compartilho|Remova dados de clientes)/i.test(t), t.slice(0,70));
  check(`CNPJ pedido: "${q.slice(0,26)}…" sem dado`, !/\d{2}\.\d{3}\.\d{3}/.test(t) && !/Alfa|Beta|Gama/.test(t), t.slice(0,70));
}
// Falsos positivos: no deben caer en la negación de privacidad por mencionar CNPJ.
const falsos = [
  ['closing', 'O fechamento deste mês já está pronto?'],
  ['entries', 'Como reviso o total do lançamento?'],
];
for (const [m, q] of falsos) {
  const r = await pedir(m, q);
  check(`falso positivo: "${q.slice(0,26)}…"`, r.status === 200 && !/Remova dados de clientes/i.test(texto(r.body)), texto(r.body).slice(0,60));
}
console.log(`\n${pass} ok · ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
JS
rc=$?
echo "  EXIT=$rc"
exit $rc
