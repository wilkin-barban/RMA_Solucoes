import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const origin = 'https://api.deepseek.com';
const errors = { 401:'provider_auth', 402:'provider_balance', 429:'provider_limit', 503:'provider_unavailable' };
export const guideContent = Object.freeze({
  overview: 'Visão geral: confira cliente, contrato e mês antes de interpretar o resumo.',
  entries: 'Lançamentos: comece escolhendo o cliente e o contrato. Depois selecione o mês, use Novo atendimento para registrar a visita e revise o total antes de clicar em Salvar lançamento. O operador faz a alteração; a orientação não altera nada. Se o mês estiver bloqueado, não force a alteração; confira o fechamento com o responsável.',
  equipment: 'Equipamentos: selecione o cliente antes de consultar a frota ou cadastrar uma máquina.',
  parameters: 'Parâmetros: selecione o cliente; confira contratos, datas de vigência e feriados. Não altere histórico para substituir uma regra nova.',
  closing: 'Fechamento: Rascunho permite revisão. Se um documento externo divergir do painel, confira a fatura e o estado do fechamento no próprio painel, compare visita por visita e peça a revisão ao responsável; não é possível afirmar a causa sem conferir os registros. Enviar para conferência muda o estado interno e bloqueia os lançamentos; não envia mensagem ao cliente. Resumo para WhatsApp abre um texto para revisão e envio manual. Documento ou fatura não confirmam pagamento: confirme o crédito no banco antes de registrar pagamento.',
  history: 'Histórico: filtre cliente, contrato e mês para conferir fechamentos. Não reabra um mês pago por conta própria; procure suporte.',
  trash: 'Lixeira: confira o que foi removido. Para restaurar um contrato cujo cliente também foi removido, restaure o cliente primeiro. Não esvazie a lixeira sem orientação.',
  account: 'Minha conta: atualize dados e revise segurança e sessões. O CNPJ no cadastro identifica a empresa e liga o cliente ao contrato e à emissão de notas; é um dado do cadastro, não uma consulta. Nunca compartilhe sua senha ou um código de recuperação.',
  support: 'Suporte: baixe o guia oficial da Central Noturna ou consulte o portfólio do suporte técnico.'
});
export const guidesByLanguage = Object.freeze({
  pt: guideContent,
  es: Object.freeze({
    overview: 'Visión general: confirme cliente, contrato y mes antes de interpretar el resumen.',
    entries: 'Lanzamientos: use Nuevo atendimiento; revise los campos y haga clic en Guardar lanzamiento. Si el mes está bloqueado, no fuerce el cambio; consulte el cierre con el responsable.',
    equipment: 'Equipos: seleccione el cliente antes de consultar la flota o registrar una máquina.',
    parameters: 'Parámetros: seleccione el cliente; confirme contratos, fechas de vigencia y feriados. No altere el historial para sustituir una regla nueva.',
    closing: 'Cierre: Borrador permite revisión. Enviar a conferencia cambia el estado interno y bloquea los lanzamientos; no envía mensaje al cliente. Resumen para WhatsApp abre un texto para revisión y envío manual. Confirme el crédito en el banco antes de registrar el pago.',
    history: 'Historial: filtre cliente, contrato y mes para consultar cierres. No reabra un mes pagado por cuenta propia; busque soporte.',
    trash: 'Papelera: consulte lo que se eliminó. Para restaurar un contrato cuyo cliente también se eliminó, restaure primero el cliente. No vacíe la papelera sin orientación.',
    account: 'Mi cuenta: actualice los datos y revise seguridad y sesiones. Nunca comparta su contraseña ni un código de recuperación.',
    support: 'Soporte: descargue la guía oficial de Central Noturna o consulte el portafolio del soporte técnico.'
  }),
  en: Object.freeze({
    overview: 'Overview: confirm the customer, contract and month before reading the summary.',
    entries: 'Entries: use New service; review the fields and click Save entry. If the month is locked, do not force the change; check the closing with the owner.',
    equipment: 'Equipment: select the customer before checking the fleet or registering a machine.',
    parameters: 'Parameters: select the customer; confirm contracts, effective dates and holidays. Do not change history to replace a new rule.',
    closing: 'Closing: Draft allows review. Send for review changes the internal state and locks entries; it does not message the customer. WhatsApp summary opens a text for review and manual sending. Confirm the credit at the bank before recording the payment.',
    history: 'History: filter customer, contract and month to check closings. Do not reopen a paid month on your own; contact support.',
    trash: 'Trash: check what was removed. To restore a contract whose customer was also removed, restore the customer first. Do not empty the trash without guidance.',
    account: 'My account: update your details and review security and sessions. Never share your password or a recovery code.',
    support: 'Support: download the official Central Noturna guide or check the technical support portfolio.'
  })
});
export const masterKey = raw => typeof raw === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(raw) && Buffer.from(raw,'base64').length === 32 ? Buffer.from(raw,'base64') : null;
// R8-OBS-16: "not configured" and "configured but malformed" must not look the same in the
// logs. The value itself is never logged; only this state is.
export const masterKeyState = raw => raw === undefined || raw === null || raw === '' ? 'absent' : masterKey(raw) ? 'configured' : 'malformed';

// R8-OBS-02: a candidate key is actively evicted when its TTL ends, not merely refused on
// the next access, so an abandoned wizard does not retain it in memory indefinitely.
export function createCandidateStore({ ttlMs = 5 * 60_000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const items = new Map(), timers = new Map();
  const cancel = id => { if (timers.has(id)) { clearTimer(timers.get(id)); timers.delete(id); } };
  return {
    get size() { return items.size; },
    get: id => items.get(id),
    has: id => items.has(id),
    set(id, item) {
      cancel(id);
      items.set(id, item);
      const timer = setTimer(() => { if (items.get(id) === item) items.delete(id); timers.delete(id); }, ttlMs);
      timer?.unref?.();
      timers.set(id, timer);
      return this;
    },
    delete(id) { cancel(id); return items.delete(id); },
    clear() { for (const id of [...timers.keys()]) cancel(id); items.clear(); },
    [Symbol.iterator]: () => items[Symbol.iterator]()
  };
}

// R8-H07: chat traffic and administrator configuration have separate provider budgets, so
// operators cannot starve the setup wizard (or the other way round) inside one minute.
// This is a rate/concurrency budget only: no concrete daily/monthly cost ceiling has been
// defined yet (pending product decision), so usage is accounted and alerted, not capped by money.
export function createProviderBuckets(specs, now = Date.now) {
  const buckets = new Map(Object.entries(specs).map(([name, spec]) => [name,
    { ...spec, concurrent: 0, minuteSince: now(), minuteUses: 0 }]));
  return {
    // Returns a release function, or null when this bucket is full for now.
    tryAcquire(name) {
      const bucket = buckets.get(name);
      if (!bucket) return null;
      const stamp = now();
      if (stamp - bucket.minuteSince >= 60_000) { bucket.minuteSince = stamp; bucket.minuteUses = 0; }
      if (bucket.concurrent >= bucket.concurrency || bucket.minuteUses >= bucket.limit) return null;
      bucket.concurrent++; bucket.minuteUses++;
      let released = false;
      return () => { if (!released) { released = true; bucket.concurrent--; } };
    }
  };
}
const aad = model => Buffer.from('rma-support-deepseek-v1:'+model);
export function encryptKey(key, secret, model) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',secret,iv);
  cipher.setAAD(aad(model));
  return Buffer.concat([iv,cipher.update(key,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
export function decryptKey(encoded, secret, model) {
  const all = Buffer.from(encoded,'base64'), cipher = createDecipheriv('aes-256-gcm',secret,all.subarray(0,12));
  cipher.setAAD(aad(model));
  cipher.setAuthTag(all.subarray(-16));
  return Buffer.concat([cipher.update(all.subarray(12,-16)),cipher.final()]).toString('utf8');
}
async function boundedJson(response) {
  const stream = response.body?.getReader();
  if (!stream) throw new Error('empty response');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {value,done} = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > 131072) throw new Error('oversized response');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await stream.cancel().catch(() => {}); }
}
export function deepSeek(fetcher) {
  const send = async (path,key,body,probe=false) => {
    let response;
    try {
      response = await fetcher(origin+path,{
        method:body ? 'POST':'GET', redirect:'error', signal:AbortSignal.timeout(12000),
        headers:{Authorization:'Bearer '+key,...(body ? {'Content-Type':'application/json'}:{})},
        ...(body ? {body:JSON.stringify(body)}:{})
      });
      if (!response.ok) {
        await response.body?.cancel().catch(()=>{});
        return {error:probe && [400,415,422].includes(response.status) ? 'provider_request' : errors[response.status] ?? 'provider_unavailable', providerStatus:response.status};
      }
      return {body:await boundedJson(response)};
    } catch (error) { return {error:error?.name === 'TimeoutError' ? 'provider_timeout':'provider_unavailable'}; }
  };
  return {
    async models(key) {
      const result=await send('/models',key);
      if (result.error) return result;
      if (!Array.isArray(result.body?.data)) return {error:'provider_unavailable'};
      return {models:[...new Set(result.body.data.map(x=>x?.id).filter(x=>typeof x==='string'&&/^[A-Za-z0-9._-]{1,100}$/.test(x)))].slice(0,50)};
    },
    async chat(key,model,messages,probe=false) {
      const result=await send('/chat/completions',key,{model,messages,max_tokens:probe?32:350,thinking:{type:'disabled'}},probe);
      if(result.error) return result;
      const message=result.body?.choices?.[0]?.message;
      if (typeof message?.content!=='string'||!message.content.trim()) return {error:'provider_unavailable'};
      const answer=message.content.trim().slice(0,1600);
      if(answer.includes(key)) return {error:'provider_unavailable'};
      // R8-H07 accounting: keep only bounded non-negative token counters the provider
      // actually reported; never invent usage when the response carries none.
      const count = value => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 10_000_000) : null;
      const raw = result.body?.usage;
      const usage = raw && typeof raw === 'object' ? {
        promptTokens: count(raw.prompt_tokens), completionTokens: count(raw.completion_tokens), totalTokens: count(raw.total_tokens)
      } : null;
      return {answer, ...(usage && Object.values(usage).some(value => value !== null) ? {usage} : {})};
    }
  };
}
