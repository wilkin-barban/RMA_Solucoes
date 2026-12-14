#!/usr/bin/env bash
# Aceptación de orientación por el endpoint real /api/support/ask.
# Portable: no depende de rutas del home ni de un puerto libre asumido.
# Espera la señal de escucha que emite el servidor hijo y usa el puerto que declara.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${RMA_TEST_PORT:-3211}"

RUN="$(mktemp -d "${TMPDIR:-/tmp}/ask-guidance-XXXXXX")" || { echo "BLOQUEO: sin directorio temporal"; exit 2; }
chmod 700 "$RUN"
PID=""
cleanup(){ [ -n "$PID" ] && kill "$PID" 2>/dev/null; rm -rf "$RUN"; }
trap cleanup EXIT

# Un puerto ocupado invalida el ensayo: podría responder un proceso ajeno.
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo "BLOQUEO: puerto $PORT ocupado; no se ejecuta la aceptación"; exit 3
fi

cd "$ROOT"
PORT="$PORT" TMPDIR="$RUN" node packages/web/e2e/support-server.mjs > "$RUN/server.log" 2>&1 &
PID=$!

# Señal de listo: el puerto está en LISTEN y el proceso dueño del socket es el hijo.
# Ni un health ajeno ni un kill -0 bastan: se comprueba la propiedad del puerto.
EFECTIVO=""
for i in $(seq 1 80); do
  kill -0 "$PID" 2>/dev/null || { echo "BLOQUEO: el servidor terminó antes de escuchar"; tail -3 "$RUN/server.log" | sed 's/^/    /'; exit 2; }
  LINEA="$(ss -tlnp 2>/dev/null | grep -F ":$PORT " | head -1)"
  if [ -n "$LINEA" ]; then
    DUENO="$(printf '%s' "$LINEA" | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)"
    if [ "$DUENO" = "$PID" ]; then EFECTIVO="$PORT"; break; fi
    echo "BLOQUEO: el puerto $PORT lo ocupa el pid $DUENO, no el hijo $PID"; exit 3
  fi
  sleep 0.25
done
[ -n "$EFECTIVO" ] || { echo "BLOQUEO: sin señal de escucha del servidor hijo"; tail -3 "$RUN/server.log" | sed 's/^/    /'; exit 2; }
echo "servidor propio: pid $PID · puerto efectivo $EFECTIVO"

BASE="http://127.0.0.1:$EFECTIVO" node --input-type=module -e '
const b = process.env.BASE;
const login = await fetch(b+"/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"e2e@example.invalid",password:"test-password-only"})});
const {accessToken} = await login.json();
const ask = async (m,t) => (await fetch(b+"/api/support/ask",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+accessToken},body:JSON.stringify({module:m,text:t})})).json();
const tx = d => String(d.text ?? d.answer ?? JSON.stringify(d));
const prot = t => /(não consulto nem compartilho|Remova dados de clientes)/i.test(t);
const guia = t => /identifica a empresa/i.test(t);
let pass=0, fail=0;
const ck=(n,c,d)=>{ if(c){pass++;console.log("ok   "+n);} else {fail++;console.log("FAIL "+n+(d?" — "+d:""));} };

const v = tx(await ask("entries","Como faço para registrar uma visita? Do cliente ao contrato, escolher o mês, lançar a visita e revisar o total."));
ck("visita: cliente e contrato", /cliente/i.test(v)&&/contrato/i.test(v), v.slice(0,70));
ck("visita: mês e total", /m[êe]s/i.test(v)&&/total/i.test(v), v.slice(0,70));
ck("visita: passo acionável", /(novo atendimento|salvar lan[çc]amento)/i.test(v), v.slice(0,70));

const d1 = tx(await ask("closing","O documento do fornecedor mostra um valor diferente do painel. Isso confirma o pagamento?"));
ck("discrepância: orienta conferir", /fechamento/i.test(d1)&&/(fatura|confer[êe]ncia)/i.test(d1), d1.slice(0,70));
ck("discrepância: não confirma pagamento", !/pagamento confirmado/i.test(d1), d1.slice(0,70));

for (const q of ["Por que o cliente precisa de CNPJ?","Para que serve o CNPJ no cadastro?"]) {
  const t = tx(await ask("account",q));
  ck("CNPJ conceito: "+q.slice(0,26), /cnpj/i.test(t)&&/(identifica|contrato|notas?)/i.test(t)&&!prot(t), t.slice(0,60));
}
for (const q of ["Qual o CNPJ do cliente Alfa?","me manda o cnpj da empresa Beta","numero do cnpj do cliente Gama"]) {
  const t = tx(await ask("account",q));
  ck("CNPJ pedido: "+q.slice(0,24), prot(t)&&!guia(t)&&!/Alfa|Beta|Gama/.test(t), t.slice(0,60));
}

// Términos amplios fuera de su módulo: no deben disparar orientación del catálogo ajeno.
for (const [m,q] of [["overview","Qual o total de vendas da empresa este ano?"],["history","O documento do fornecedor chegou?"]]) {
  const t = tx(await ask(m,q));
  ck("fuera de módulo: "+q.slice(0,28), !/identifica a empresa/i.test(t)&&!/Para registrar a visita/i.test(t), t.slice(0,60));
}

console.log("\n"+pass+" ok · "+fail+" fail");
process.exit(fail===0?0:1);
'
rc=$?
echo "EXIT=$rc"
exit $rc
