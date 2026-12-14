import { operationalGuidance, operationalRadar, visitBreakdown } from '../services/support-operational.js';
import { restorePrompt, savePrompt, scanPromptContent } from '../services/support-prompt.js';
import { catalogAnswer, conversationPlan, createConversationMemory } from '../services/support-conversation.js';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import { verifyPassword } from '../auth.js';
import { createCandidateStore, createProviderBuckets, deepSeek, decryptKey, encryptKey, guideContent, guidesByLanguage, masterKey, masterKeyState } from '../services/support.js';
import { DEFAULT_MASTER, buildAskMessages, parseProviderAnswer, classifyIntent, helpAction, hasPersonalData, hasSecretMention, helpModule, helpTopic } from '../services/support-ask.js';
import { auditContext } from '../services/request-context.js';

const guide = new URL('../../../../docs/central-noturna-guia-primeiros-passos.pdf', import.meta.url);
const sample = new URL('../services/support-sample.png', import.meta.url);
const password = z.string().min(1).max(200);
const pass = z.strictObject({currentPassword:password});
const candidateInput = pass.extend({apiKey:z.string().regex(/^[A-Za-z0-9_-]{12,200}$/).refine(s=>!/\s/.test(s))});
const model = z.string().regex(/^[A-Za-z0-9._-]{1,100}$/).refine(s=>!/\s/.test(s));
const selection=z.strictObject({model});
const probe=selection.extend({kind:z.enum(['text','vision'])});
const operationQuery=z.strictObject({
  clientId:z.uuid(),contractId:z.uuid(),month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),entryId:z.uuid().optional()
});
const conversationInput=z.strictObject({
  module:z.enum(Object.keys(guideContent)),thread:z.uuid(),
  text:z.string().trim().min(1).max(600),scope:operationQuery.optional()
});
const CODE_TEXT={
  paid:{pt:'o mês já está pago',es:'el mes ya está pagado',en:'the month is already paid'},
  create_closing:{pt:'criar o fechamento do mês',es:'crear el cierre del mes',en:'create the month closing'},
  review_draft:{pt:'revisar o rascunho do fechamento',es:'revisar el borrador del cierre',en:'review the closing draft'},
  review_sent:{pt:'confirmar o envio ao cliente',es:'confirmar el envío al cliente',en:'confirm the delivery to the customer'},
  review_billed:{pt:'verificar o crédito da fatura',es:'verificar el crédito de la factura',en:'verify the invoice credit'},
  complete_invoice:{pt:'completar os dados da fatura',es:'completar los datos de la factura',en:'complete the invoice data'},
  register_invoice:{pt:'registrar a fatura',es:'registrar la factura',en:'register the invoice'},
  invoice_below_total:{pt:'corrigir a fatura externa que ficou abaixo do total apurado',es:'corregir la factura externa que quedó por debajo del total calculado',en:'correct the external invoice that is below the calculated total'},
  mark_billed:{pt:'marcar o mês como faturado',es:'marcar el mes como facturado',en:'mark the month as billed'},
  verify_credit:{pt:'verificar o crédito do fechamento',es:'verificar el crédito del cierre',en:'verify the closing credit'},
  rate_expiring:{pt:'revisar a tarifa que vence',es:'revisar la tarifa que vence',en:'review the expiring rate'},
  paid_locked:{pt:'o mês pago bloqueia a edição da visita',es:'el mes pagado bloquea la edición de la visita',en:'the paid month blocks the visit edition'},
  month_locked:{pt:'o mês fechado bloqueia a edição da visita',es:'el mes cerrado bloquea la edición de la visita',en:'the closed month blocks the visit edition'},
  link_equipment:{pt:'vincular o equipamento à visita',es:'vincular el equipo a la visita',en:'link the equipment to the visit'},
  register_part:{pt:'registrar as peças da visita',es:'registrar las piezas de la visita',en:'register the visit parts'},
  no_known_block:{pt:'não encontrei bloqueio conhecido nesta visita',es:'no encontré un bloqueo conocido en esta visita',en:'no known block found for this visit'}
};

const askInput=z.strictObject({
  module:z.enum(Object.keys(guideContent)),
  text:z.string().trim().min(1).max(600),scope:operationQuery.optional()
});
const promptInput=pass.extend({content:z.string().trim().min(20).max(4000)});
const promptTestInput=z.strictObject({content:z.string().trim().min(20).max(4000)});
const promptRestoreInput=pass.extend({version:z.number().int().min(1).max(1000000)});
const minute=60000;

export function registerSupport(app,{db,config,fetcher}) {
  const secret=masterKey(config.supportMasterKey);
  // R8-OBS-16: a malformed master key is logged distinctly from an absent one (never its value).
  if(masterKeyState(config.supportMasterKey)==='malformed')
    app.log.warn({code:'support_master_key_malformed'},'support master key is configured but malformed; provider configuration is unavailable');
  const adminIds=new Set(config.supportAdminIds ?? []);
  const provider=deepSeek(fetcher);
  const candidates=createCandidateStore(), attempts=new Map(), conversations=createConversationMemory();
  // R8-H07: separate minute/concurrency budgets for operator chat and admin configuration.
  const buckets=createProviderBuckets({chat:{limit:30,concurrency:2},config:{limit:12,concurrency:1}});
  let guideCache=null;
  if(secret) db.exec('CREATE TABLE IF NOT EXISTS support_provider (id INTEGER PRIMARY KEY CHECK(id=1), encrypted TEXT NOT NULL, model TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0)');
  if(secret) db.exec('CREATE TABLE IF NOT EXISTS support_prompt (id INTEGER PRIMARY KEY CHECK(id=1), content TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)');
  if(secret) db.exec('CREATE TABLE IF NOT EXISTS support_prompt_history (version INTEGER PRIMARY KEY, content TEXT NOT NULL, updated_at TEXT NOT NULL)');
  // R8-H07 accounting (calls and provider-reported tokens per UTC day and route) plus the
  // last provider fault an administrator should see. No concrete cost ceiling is defined
  // yet: that budget/cutoff is a pending product decision, so nothing here caps by money.
  if(secret) db.exec('CREATE TABLE IF NOT EXISTS support_usage (day TEXT NOT NULL, route TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, total_tokens INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,route))');
  if(secret) db.exec('CREATE TABLE IF NOT EXISTS support_provider_alert (id INTEGER PRIMARY KEY CHECK(id=1), code TEXT NOT NULL, route TEXT NOT NULL, at TEXT NOT NULL)');
  const promptMaster=()=>{
    if(!secret) return DEFAULT_MASTER;
    return db.prepare('SELECT content FROM support_prompt WHERE id=1').get()?.content ?? DEFAULT_MASTER;
  };
  const active=()=>secret && db.prepare('SELECT encrypted,model,enabled FROM support_provider WHERE id=1').get();
  const providerAlert=()=>secret?db.prepare('SELECT code,route,at FROM support_provider_alert WHERE id=1').get()??null:null;
  const usageToday=()=>{
    const day=new Date().toISOString().slice(0,10);
    const row=secret?db.prepare('SELECT COALESCE(SUM(calls),0) AS calls,COALESCE(SUM(prompt_tokens),0) AS promptTokens,COALESCE(SUM(completion_tokens),0) AS completionTokens,COALESCE(SUM(total_tokens),0) AS totalTokens,COALESCE(SUM(errors),0) AS errors FROM support_usage WHERE day=?').get(day):null;
    return {day,calls:row?.calls??0,promptTokens:row?.promptTokens??0,completionTokens:row?.completionTokens??0,totalTokens:row?.totalTokens??0,errors:row?.errors??0};
  };
  const status=user=>{
    const row=active();
    const canManage=Boolean(secret&&user.sid&&adminIds.has(user.sub));
    // R8-OBS-06: non-administrators only learn what the mascot needs (configured/enabled);
    // the model, usage accounting and provider alert are administrator-only.
    return {canManage,configured:Boolean(row),enabled:Boolean(row?.enabled),model:canManage?row?.model??null:null,
      ...(canManage?{providerUsage:usageToday(),providerAlert:providerAlert(),costCeilingConfigured:false}:{})};
  };
  // R8-H07/R8-OBS-04: every provider call is accounted, and auth/balance/limit faults
  // raise a persistent admin-visible alert plus a distinguishable log line, even when the
  // operator only sees the local fallback. Secrets and provider bodies are never recorded.
  const recordProvider=(request,route,result)=>{
    if(!secret||!result)return;
    try{
      const day=new Date().toISOString().slice(0,10), usage=result.usage??{};
      db.prepare(`INSERT INTO support_usage VALUES (?,?,1,?,?,?,?) ON CONFLICT(day,route) DO UPDATE SET
        calls=calls+1,prompt_tokens=prompt_tokens+excluded.prompt_tokens,completion_tokens=completion_tokens+excluded.completion_tokens,
        total_tokens=total_tokens+excluded.total_tokens,errors=errors+excluded.errors`)
        .run(day,route,usage.promptTokens??0,usage.completionTokens??0,usage.totalTokens??0,result.error?1:0);
      if(result.error){
        if(['provider_auth','provider_balance','provider_limit'].includes(result.error)){
          db.prepare('INSERT INTO support_provider_alert VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code,route=excluded.route,at=excluded.at')
            .run(result.error,route,new Date().toISOString());
          (request?.log??app.log).warn({code:result.error,route,providerStatus:result.providerStatus??null},'support provider needs administrator attention');
        }
      }else db.prepare('DELETE FROM support_provider_alert WHERE id=1').run();
    }catch(problem){(request?.log??app.log).warn({err:problem,route},'support provider usage could not be recorded');}
  };
  // R8-OBS-05: configuration changes leave an audit trail (who/when/what) in the existing
  // audit_events table, without the key, the prompt text or any other secret.
  const recordAudit=(request,action,entityId=null)=>{
    const {clientOrigin,correlationId}=auditContext(request);
    try{db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(),'support',entityId,action,request.user.sub,new Date().toISOString(),clientOrigin,correlationId);}
    catch(problem){request.log.warn({err:problem,action},'support audit event could not be recorded');}
  };
  const fail=(reply,status,error)=>reply.code(status).send({error});
  const upstream=(reply,error)=>fail(reply,['provider_auth','provider_request'].includes(error)?422:error==='provider_balance'?402:error==='provider_timeout'?504:error==='provider_limit'?429:502,error);
  const admit=(id,kind,limit,window=minute)=>{
    const now=Date.now();
    for(const [k,v] of attempts) if(v.until<=now) attempts.delete(k);
    const k=kind+':'+id, old=attempts.get(k);
    if(old && old.n>=limit || !old&&attempts.size>=512) return false;
    attempts.set(k,old?{...old,n:old.n+1}:{until:now+window,n:1});
    return true;
  };
  const authorize=(request,reply)=>{
    if(!status(request.user).canManage){fail(reply,403,'support_forbidden');return false;}
    return true;
  };
  const reauth=(request,reply,currentPassword)=>{
    if(!admit(request.user.sub,'password',12,5*minute)){fail(reply,429,'support_limit');return false;}
    const user=db.prepare('SELECT password_hash FROM users WHERE id=?').get(request.user.sub);
    if(!user||!verifyPassword(currentPassword,user.password_hash)){fail(reply,403,'support_reauth');return false;}
    return true;
  };
  const BUCKET_FULL=Symbol('bucket-full');
  const limited=async(reply,task,bucket='chat',{failReply=true}={})=>{
    const release=buckets.tryAcquire(bucket);
    if(!release){if(failReply)fail(reply,429,'support_limit');return failReply?null:BUCKET_FULL;}
    try{return await task();}finally{release();}
  };
  const candidateFor=request=>{
    const item=candidates.get(request.user.sid);
    if(!item||item.user!==request.user.sub||item.expires<=Date.now()){candidates.delete(request.user.sid);return null;}
    return item;
  };
  const imageMessage=async(text,file=sample)=>({role:'user',content:[
    {type:'text',text},{type:'image_url',image_url:{url:'data:image/png;base64,'+(await readFile(file)).toString('base64')}}
  ]});
  app.register(async api=>{
    api.addHook('onRequest',app.authenticate);
    api.addHook('onRequest',async(_request,reply)=>{reply.header('Cache-Control','no-store');});
    // R8-OBS-06: routes that project panel data require a session-bound token; a legacy
    // token without sid is refused there. /status, /help and /guide stay reachable with a
    // legacy token (status is minimal, help/guide are static reviewed content).
    api.addHook('preHandler',async(request,reply)=>{
      const route=request.routeOptions?.url;
      if(['/api/support/operational','/api/support/radar','/api/support/notices'].includes(route)&&!request.user?.sid)
        return fail(reply,401,'unauthorized');
    });
    api.get('/status',async request=>status(request.user));
    api.get('/help/:module',async(request,reply)=>{
      const name=request.params.module;
      if(!Object.hasOwn(guideContent,name))return fail(reply,404,'support_module');
      return {guidance:guideContent[name]};
    });
    api.get('/guide',async(request,reply)=>{
      // R8-OBS-16: per-user rate limit, and the 6 MB PDF is read once and cached until
      // the file's mtime/size change, instead of being re-read on every download.
      if(!admit(request.user.sub,'guide',6))return fail(reply,429,'support_limit');
      try{
        const info=await stat(guide);
        if(!guideCache||guideCache.mtimeMs!==info.mtimeMs||guideCache.size!==info.size){
          const bytes=await readFile(guide);
          if(bytes.subarray(0,5).toString()!=='%PDF-') return fail(reply,404,'guide_unavailable');
          guideCache={bytes,mtimeMs:info.mtimeMs,size:info.size,version:createHash('sha256').update(bytes).digest('hex').slice(0,12)};
        }
        return reply.type('application/pdf').header('X-Content-Type-Options','nosniff')
          .header('X-RMA-Guide-Version',guideCache.version)
          .header('Content-Disposition','attachment; filename="central-noturna-guia-primeiros-passos.pdf"').send(guideCache.bytes);
      }catch(error){if(error.code==='ENOENT')return fail(reply,404,'guide_unavailable');throw error;}
    });
    api.get('/operational',async(request,reply)=>{
      const input=operationQuery.safeParse(request.query);
      if(!input.success)return fail(reply,400,'support_input');
      const result=operationalGuidance(db,input.data);
      return result??fail(reply,404,'support_scope');
    });
    api.get('/radar',async()=>operationalRadar(db));
    api.get('/notices',async()=>{
      const {count}=db.prepare('SELECT count(*) AS count FROM notifications WHERE resolved_at IS NULL AND dismissed_at IS NULL').get();
      return {hasPending:count>0};
    });
    api.post('/candidate',{bodyLimit:4096},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const sid=request.user.sid;
      // Beginning a new attempt invalidates any older proof, in-flight or complete.
      candidates.delete(sid);
      const input=candidateInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      if(!reauth(request,reply,input.data.currentPassword))return;
      for(const [id,c] of candidates) if(c.expires<=Date.now())candidates.delete(id);
      if(candidates.size>=32)return fail(reply,429,'support_limit');
      const item={user:request.user.sub,key:input.data.apiKey,expires:Date.now()+5*minute,models:[],selected:null,proofs:new Set()};
      candidates.set(sid,item);
      const result=await limited(reply,()=>provider.models(item.key),'config');
      recordProvider(request,'candidate',result);
      if(candidateFor(request)!==item)return fail(reply,409,'support_candidate');
      if(!result||result.error||!result.models.length){
        candidates.delete(sid);
        if(!result)return;
        return upstream(reply,result.error??'provider_unavailable');
      }
      item.models=result.models;
      return {models:item.models};
    });
    api.post('/candidate/test',{bodyLimit:1024},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=probe.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      const c=candidateFor(request);
      if(!c||!c.models.includes(input.data.model)||c.testing)return fail(reply,409,'support_candidate');
      // R8-OBS-16: the probe endpoint also has a per-user limit, not only the global bucket.
      if(!admit(request.user.sub,'candidate-test',10))return fail(reply,429,'support_limit');
      const choice=input.data.model, kind=input.data.kind;
      if(c.selected!==choice){c.proofs.clear();c.selected=choice;}
      c.proofs.delete(kind);
      c.testing=true;
      try{
        const messages=[kind==='text'?{role:'user',content:'Em pt-BR, responda apenas OK.'}:await imageMessage('Qual é a cor do quadrado central? Em pt-BR, responda apenas o nome da cor.')];
        const result=await limited(reply,()=>provider.chat(c.key,choice,messages,true),'config');
        recordProvider(request,'candidate-test',result);
        if(!result)return;
        if(candidateFor(request)!==c)return fail(reply,409,'support_candidate');
        if(result.error)return upstream(reply,result.error);
        const recognized=result.answer.toUpperCase().replace(/[.!]$/,'');
        const expected=kind==='text'?'OK':'AZUL';
        // Return only fixed tokens from this synthetic test, never free-form provider output.
        const colors=['AZUL','VERDE','VERMELHO','ROSA','AMARELO','BRANCO','PRETO','LARANJA','ROXO','CINZA','MARROM'];
        if(recognized!==expected)return reply.code(422).send({error:'support_probe',answer:kind==='vision'&&colors.includes(recognized)?recognized:null});
        c.proofs.add(kind);
        return {verified:true,kind,answer:expected};
      }finally{c.testing=false;}
    });
    api.delete('/candidate',async(request,reply)=>{
      if(!authorize(request,reply))return;
      candidates.delete(request.user.sid);
      return reply.code(204).send();
    });
    api.put('/config',{bodyLimit:1024},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=selection.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      const c=candidateFor(request);
      if(!c||c.testing||c.selected!==input.data.model||!c.proofs.has('text')||!c.proofs.has('vision'))return fail(reply,409,'support_candidate');
      const enabled=Number(active()?.enabled??0);
      db.prepare('INSERT INTO support_provider VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET encrypted=excluded.encrypted, model=excluded.model').run(encryptKey(c.key,secret,c.selected),c.selected,enabled);
      candidates.clear();
      recordAudit(request,'support.config_saved',c.selected);
      return status(request.user);
    });
    api.put('/enabled',{bodyLimit:2048},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=pass.extend({enabled:z.boolean()}).safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      if(!reauth(request,reply,input.data.currentPassword))return;
      if(!active())return fail(reply,409,'support_unconfigured');
      db.prepare('UPDATE support_provider SET enabled=? WHERE id=1').run(Number(input.data.enabled));
      recordAudit(request,input.data.enabled?'support.enabled':'support.disabled');
      if(!input.data.enabled)candidates.clear();
      return status(request.user);
    });
    api.delete('/config',{bodyLimit:2048},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=pass.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      if(!reauth(request,reply,input.data.currentPassword))return;
      const removed=db.prepare('DELETE FROM support_provider WHERE id=1').run();
      if(removed.changes)recordAudit(request,'support.config_deleted');
      candidates.clear();
      return reply.code(204).send();
    });
    api.get('/prompt',async(request,reply)=>{
      if(!authorize(request,reply))return;
      const row=db.prepare('SELECT content,version,updated_at FROM support_prompt WHERE id=1').get();
      return {content:row?.content??DEFAULT_MASTER,version:row?.version??0,updatedAt:row?.updated_at??null,customized:Boolean(row)};
    });
    api.put('/prompt',{bodyLimit:8192},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=promptInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      // R8-OBS-01: refuse secrets/personal data before they can egress on every call.
      const sensitive=scanPromptContent(input.data.content);
      if(sensitive)return reply.code(422).send({error:'support_prompt_sensitive',reason:sensitive});
      if(!reauth(request,reply,input.data.currentPassword))return;
      const saved=savePrompt(db,input.data.content);
      recordAudit(request,'support.prompt_saved',String(saved.version));
      return saved;
    });
    api.get('/prompt/history',async(request,reply)=>{
      if(!authorize(request,reply))return;
      const rows=db.prepare('SELECT version,content,updated_at FROM support_prompt_history ORDER BY version DESC LIMIT 20').all();
      return {versions:rows.map(row=>({version:row.version,content:row.content,updatedAt:row.updated_at}))};
    });
    api.post('/prompt/test',{bodyLimit:8192},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=promptTestInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      const sensitive=scanPromptContent(input.data.content);
      if(sensitive)return reply.code(422).send({error:'support_prompt_sensitive',reason:sensitive});
      const row=active();
      if(!row?.enabled)return fail(reply,503,'support_unavailable');
      if(!admit(request.user.sub,'prompt-test',4))return fail(reply,429,'support_limit');
      let key;
      try{key=decryptKey(row.encrypted,secret,row.model);}catch{request.log.warn({code:'support_key_undecryptable',route:'prompt-test'},'support provider key could not be decrypted');return fail(reply,503,'support_key_undecryptable');}
      // A dry run of one candidate text: fixed guards, the module guide and a closed topic and
      // action. It never reads the active version, never stores anything and carries no customer data.
      const {messages,context}=buildAskMessages({master:input.data.content,module:'closing',intent:'help',language:'pt',guide:guideContent.closing,radar:null,guidance:null,topic:'closing',action:'review'});
      const result=await limited(reply,()=>provider.chat(key,row.model,messages),'config');
      recordProvider(request,'prompt-test',result);
      if(!result)return;
      // R8-OBS-04: keep 401/402/429 distinguishable for the administrator.
      if(result.error)return upstream(reply,result.error);
      // The panel's dry run returns a server-built result: never the provider's raw text.
      const rejected='O provedor devolveu conteúdo fora do contrato. Nada dele é mostrado ao operador.';
      const parsed=parseProviderAnswer(result.answer,{module:'closing',intent:'help',asked:{topic:null,action:null}});
      if(!parsed)return {verdict:'rejected',diagnostic:rejected,classification:null,preview:null};
      if(parsed.kind!=='guidance')return {verdict:'rejected',diagnostic:rejected,classification:null,preview:null};
      const prefix={create:'Para criar:',review:'Para revisar:',send:'Para enviar:',invoice:'Para faturar:'}[parsed.action]??'';
      const target=helpModule(parsed.topic)??'closing';
      return {verdict:'approved',diagnostic:null,classification:parsed,preview:prefix+' '+(guideContent[target]??'')};
    });
    api.post('/prompt/restore',{bodyLimit:1024},async(request,reply)=>{
      if(!authorize(request,reply))return;
      const input=promptRestoreInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      if(!reauth(request,reply,input.data.currentPassword))return;
      // A version archived before the scan existed must not re-activate sensitive text.
      const archived=db.prepare('SELECT content FROM support_prompt_history WHERE version=?').get(input.data.version);
      if(archived&&scanPromptContent(archived.content))
        return reply.code(422).send({error:'support_prompt_sensitive',reason:scanPromptContent(archived.content)});
      // Restoring never rewrites the past: the active version is archived and the restored text
      // becomes a new version in the same transaction (archive pruned to the newest 20).
      const restored=restorePrompt(db,input.data.version);
      if(!restored)return fail(reply,404,'support_input');
      recordAudit(request,'support.prompt_restored',String(restored.version));
      return restored;
    });
    api.post('/conversation',{bodyLimit:8192},async(request,reply)=>{
      if(!request.user.sid)return fail(reply,401,'unauthorized');
      const input=conversationInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      // R8-H02: this catalogue is 100% local, so it must not require the provider to be
      // configured/enabled nor decrypt its key; it works before setup and if the master
      // key rotated. Only the session-bound token and the per-user limit apply.
      if(!admit(request.user.sub,'conversation',16))return fail(reply,429,'support_limit');
      const {module,thread,text,scope}=input.data, user=request.user;
      const context=JSON.stringify([module,scope?.clientId,scope?.contractId,scope?.month,scope?.entryId]);
      const plan=conversationPlan(module,text,conversations.read(user,thread,context));
      if(plan.localOperation){
        if(plan.localOperation==='calculation'){
          conversations.write(user,thread,context,null);
          let breakdown=null, failure=null;
          try{breakdown=scope?.entryId?visitBreakdown(db,scope):null;}
          catch(problem){failure=problem;}
          // Only the known missing-vigência condition sends the operator to the tariffs. Anything else
          // (a broken snapshot, a database read) is logged and reported as what it is, without pointing
          // at tariffs that may be fine (review R2-002, R4-001).
          if(failure&&failure.code!=='missing_rate_schedule'){
            request.log.error({err:failure},'support visit breakdown failed');
            return {source:'local',reason:'clarify',answer:'Não consegui ler o cálculo desta visita agora. Tente novamente em instantes; se persistir, avise o suporte técnico.'};
          }
          if(scope?.entryId&&!breakdown)return {source:'local',reason:'clarify',answer:'Não consegui ler o cálculo desta visita. Confira a vigência de tarifas que cobre a data em Parâmetros › Tarifas por vigência e tente novamente.'};
          return breakdown?{source:'panel',answer:'Componentes do cálculo da visita:',breakdown}:
            {source:'local',reason:'clarify',answer:'Selecione uma visita em Lançamentos e tente novamente.'};
        }
        const current=scope?operationalGuidance(db,scope):null;
        const operation=current?.[plan.localOperation];
        const guide=module==='closing'?(operation==='create_closing'?'closing-create':operation==='review_draft'?'closing-review':null):null;
        conversations.write(user,thread,context,guide?{guide}:null);
        return operation?{source:'panel',operation,...(guide?{offerGuide:true}:{})}:
          {source:'local',reason:'clarify',answer:plan.localOperation==='visit'?'Abra uma visita em Lançamentos usando Editar ou Peças, e tente novamente.':'Selecione cliente, contrato e mês para eu verificar.'};
      }
      conversations.write(user,thread,context,plan.prior);
      if(plan.reply)return plan.reply;
      const extra={...(plan.topic.guide?{offerGuide:true}:{}),...(plan.topic.diagnostic?{diagnostic:plan.topic.diagnostic}:{})};
      // The catalogued answer is served as the panel wrote it. Three review rounds showed that deciding
      // whether the provider's prose is really Portuguese cannot be done reliably with a word list
      // (review R2-001, R2-002, R3-001, R3-002), so the model's text is not used here at all: the
      // provider stays behind the free mode (/ask) and this chat answers from the reviewed
      // local facts. Nothing is sent to the provider on this path.
      return {source:'local',answer:catalogAnswer(plan.topic),...extra};
    });
    api.delete('/conversation',async(request,reply)=>{
      if(!request.user.sid)return fail(reply,401,'unauthorized');
      conversations.clear(request.user);
      return {ok:true};
    });
    api.post('/ask',{bodyLimit:4096},async(request,reply)=>{
      if(!request.user.sid)return fail(reply,401,'unauthorized');
      const input=askInput.safeParse(request.body);
      if(!input.success)return fail(reply,400,'support_input');
      const {module,text,scope}=input.data;
      // The panel speaks pt-BR: a question in Spanish or English still gets the
      // visible answer in Portuguese (auditoria 16/12, A4).
      const language='pt';
      // Codes are the panel's vocabulary; the chat speaks about work, not about identifiers.
      const phrase=code=>CODE_TEXT[code]?.[language]??code;
      const local={
        pt:{privacy:'Remova dados de clientes da pergunta (nome completo, e-mail, telefone ou documento). O modo livre não envia esses dados ao provedor.',scope:'Só consigo ajudar com a Central Noturna: pendências do contrato selecionado, o próximo passo ou o tutorial do módulo. Para outros assuntos, fale com o suporte técnico.',select:'Selecione cliente, contrato e mês para eu verificar as pendências.',pending:list=>`Pendências do escopo selecionado: ${list.join('; ')}.`,nextStep:step=>`Próximo passo indicado pelo painel: ${step}.`,clear:'O escopo selecionado não tem pendências.',act:a=>({create:'Para criar:',review:'Para revisar:',send:'Para enviar:',invoice:'Para faturar:'})[a]??'',paid:'O mês está pago: não há pendências.',secret:'Por segurança, nunca compartilhe senhas, códigos ou tokens pelo chat. Fale com o suporte técnico por um canal oficial.',unavailable:'O modo livre precisa do provedor configurado. Use o tutorial do módulo.',clarify:'Não consegui confirmar essa resposta agora. Tente reformular ou abra o tutorial do módulo.',help:text=>`Orientação do módulo: ${text}`,greeting:'Olá! Posso ajudar com pendências do contrato selecionado, o próximo passo ou o tutorial do módulo.'},
        es:{privacy:'Quita los datos de clientes de la pregunta (nombre completo, correo, teléfono o documento). El modo libre no envía esos datos al proveedor.',scope:'Solo puedo ayudar con la Central Noturna: pendientes del contrato seleccionado, el próximo paso o el tutorial del módulo. Para otros temas, habla con soporte técnico.',select:'Selecciona cliente, contrato y mes para verificar los pendientes.',pending:list=>`Pendientes del escopo seleccionado: ${list.join('; ')}.`,nextStep:step=>`Próximo paso indicado por el panel: ${step}.`,clear:'El escopo seleccionado no tiene pendientes.',act:a=>({create:'Para crear:',review:'Para revisar:',send:'Para enviar:',invoice:'Para facturar:'})[a]??'',paid:'El mes está pagado: no hay pendientes.',secret:'Por seguridad, nunca compartas contraseñas, códigos ni tokens por el chat. Habla con soporte técnico por un canal oficial.',unavailable:'El modo libre necesita el proveedor configurado. Usa el tutorial del módulo.',clarify:'No pude confirmar esa respuesta ahora. Reformula la pregunta o abre el tutorial del módulo.',help:text=>`Orientación del módulo: ${text}`,greeting:'¡Hola! Puedo ayudar con pendientes del contrato seleccionado, el próximo paso o el tutorial del módulo.'},
        en:{privacy:'Remove customer data from the question (full name, e-mail, phone or document). Free mode does not send it to the provider.',scope:'I can only help with Central Noturna: pending items for the selected contract, the next step or the module tutorial. For anything else, contact support.',select:'Select a customer, contract and month so I can check pending items.',pending:list=>`Pending items in the selected scope: ${list.join('; ')}.`,nextStep:step=>`Next step from the panel: ${step}.`,clear:'The selected scope has no pending items.',act:a=>({create:'To create:',review:'To review:',send:'To send:',invoice:'To invoice:'})[a]??'',paid:'The month is paid: there are no pending items.',secret:'For your safety, never share passwords, codes or tokens in this chat. Contact technical support through an official channel.',unavailable:'Free mode needs the configured provider. Use the module tutorial.',clarify:'I could not confirm that answer now. Rephrase the question or open the module tutorial.',help:text=>`Module guidance: ${text}`,greeting:'Hello! I can help with pending items for the selected contract, the next step or the module tutorial.'}
      }[language];
      if(hasPersonalData(text))return {source:'local',reason:'privacy',answer:local.privacy};
      const intent=classifyIntent(text);
      // El tema del módulo enruta a su guía curada antes de cerrar el alcance.
      // Solo términos de tema, nunca datos del operador.
      const moduleTerms={
        entries:/(visita|lan[çc]amento|atendimento|novo atendimento|total)/i,
        closing:/(discrep|diverg|documento|fatura|valor diferente|confer[êe]ncia)/i,
        account:/cnpj/i,
      };
      // Con CNPJ solo se orienta la pregunta de concepto. Cualquier otra mención
      // (directa o indirecta) es un pedido de valor y va a la negación de privacidad.
      const mencionaCnpj=/cnpj/i.test(text);
      const preguntaConcepto=/(por\s*que|porque|para\s+que|o\s+que\s+[ée]|qual\s+(?:a\s+)?(?:fun[çc][ãa]o|finalidade)|serve)/i.test(text);
      if(intent==='other'&&mencionaCnpj&&!preguntaConcepto){
        return {source:'local',reason:'privacy',answer:local.privacy};
      }
      if(intent==='other'&&moduleTerms[module]?.test(text)){
        const catalog=guidesByLanguage[language]??guidesByLanguage.es;
        return {source:'local',reason:'guide',answer:catalog[module]??guideContent[module]};
      }
      if(intent==='other')return {source:'local',reason:'scope',answer:local.scope};
      // R8-OBS-16: a greeting is answered locally with a single rate-limit bucket; it
      // never spends a provider call (the closed schema has no greeting kind anyway).
      if(intent==='greeting'){
        if(!admit(request.user.sub,'ask',8))return fail(reply,429,'support_limit');
        return {source:'local',answer:local.greeting};
      }
      // Help must name a reviewed topic and a closed action; guessing would answer a different
      // question, and the raw text never travels to decide it.
      const help=intent==='help'?{topic:helpTopic(text),action:helpAction(text)}:null;
      // One module for the requested topic, shared by the provider and the local fallback.
      const guideModule=(help?.topic?helpModule(help.topic):null)??module;
      if(help&&(!help.topic||!help.action))return {source:'local',reason:'clarify',answer:local.clarify};
      const catalog=guidesByLanguage[language]??guidesByLanguage.pt;
      const guidance=scope?operationalGuidance(db,scope):null;
      // An absent selection and a foreign one both need the operator to select again; only the
      // panel decides that, never the provider.
      if(scope&&!guidance)return {source:'local',reason:'scope',answer:local.select};
      // Filter inside the query so the limit applies to the selected scope, not to the whole fleet.
      const items=scope?operationalRadar(db,new Date(),scope).items:[];
      // The administrator's Master Prompt is the configured instruction set, so the free mode asks the
      // provider with it plus the reviewed facts. The operator's question still never leaves the server:
      // only its classified intent, the allowed facts and the language travel (R2-001, R3-001, R3-002).
      const row=active();
      if(row?.enabled&&admit(request.user.sub,'ask',8)){
        let key;
        try{key=decryptKey(row.encrypted,secret,row.model);}catch{
          key=null;
          request.log.warn({code:'support_key_undecryptable',route:'ask'},'support provider key could not be decrypted; local fallback');
        }
        if(key){
          const {messages,context}=buildAskMessages({master:promptMaster(),module,intent,language,guide:catalog[guideModule]??guideContent[guideModule],radar:{items},guidance,topic:help?.topic,action:help?.action});
          const result=await limited(reply,()=>provider.chat(key,row.model,messages),'chat',{failReply:false});
          // A full chat bucket or a provider fault falls back to the local answer below
          // instead of failing the operator; the fault is accounted/alerted for the admin.
          if(result!==BUCKET_FULL)recordProvider(request,'ask',result);
          if(result&&result!==BUCKET_FULL){
            // A provider failure must not cost the operator the local answer the spec promises.
            // A provider answer that names a credential is replaced by the server's own warning.
            if(!result.error&&hasSecretMention(result.answer))return {source:'local',reason:'secret',answer:local.secret};
            // The model only classifies; every visible sentence is composed here from reviewed facts.
            const schema=result.error?null:parseProviderAnswer(result.answer,{module,intent,asked:{topic:help?.topic??helpTopic(text),action:help?.action??helpAction(text)}});
            if(schema?.kind==='refusal')return {source:'local',reason:'scope',answer:local.scope};
            if(schema?.kind==='guidance'){
              const target=helpModule(schema.topic)??module;
              return {source:'provider',composed:true,answer:local.act(schema.action)+' '+local.help((catalog[target]??guideContent[target]))};
            }
            // Status and next step read the panel, never the provider's prose.
            if(schema?.kind==='status'||schema?.kind==='next_step'){
              const kind=schema.kind;
              if(!scope)return {source:'local',reason:'scope',answer:local.select};
              if(kind==='status'){
                const codes=[...new Set(items.map(item=>item.code))];
                return {source:'local',reason:'panel',answer:codes.length?local.pending(codes.map(phrase)):(guidance.month==='paid'?local.paid:local.clear)};
              }
              if(guidance.month==='paid')return {source:'local',reason:'panel',answer:local.paid};
              const step=guidance.month??guidance.visit??guidance.reminder??items[0]?.code??null;
              return {source:'local',reason:'panel',answer:step?local.nextStep(phrase(step)):local.clear};
            }
          }
        }
      }
      if(intent==='help'){
        const target=helpModule(help.topic)??module;
        return {source:'local',reason:'panel',answer:local.help((guidesByLanguage[language]??guidesByLanguage.pt)[target]??guideContent[target])};
      }
      if(intent==='status'||intent==='next_step'){
        if(!scope)return {source:'local',reason:'scope',answer:local.select};
        if(intent==='status'){
          const codes=[...new Set(items.map(item=>item.code))];
          if(!codes.length)return {source:'local',reason:'panel',answer:guidance.month==='paid'?local.paid:local.clear};
          return {source:'local',reason:'panel',answer:local.pending(codes.map(phrase))};
        }
        if(guidance.month==='paid')return {source:'local',reason:'panel',answer:local.paid};
        const step=guidance.month??guidance.visit??guidance.reminder??items[0]?.code??null;
        return {source:'local',reason:'panel',answer:step?local.nextStep(phrase(step)):local.clear};
      }
      return {source:'local',reason:'clarify',answer:local.clarify};
    });
  },{prefix:'/api/support'});
}
