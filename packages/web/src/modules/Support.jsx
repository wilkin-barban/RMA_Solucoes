import { GuideBeacon, RadarItems, SupportDiagnosis, useRadar } from './SupportTools.jsx';
import { guideOptions, radarKey, resolveGuideTarget } from './support-assistance.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { browserMascotStorage, claimNamingInvite, mascotGreeting, normalizeMascotName, readMascotName, saveMascotName } from './support-identity.mjs';
import { canOpenClosing, guidanceMessage, operationalModules, reminderScope } from './support-reminders.mjs';

const pdfName = 'central-noturna-guia-primeiros-passos.pdf';
const errors = {
  support_forbidden:'Sua conta não pode configurar o provedor nesta sessão.',
  support_reauth:'Não foi possível confirmar sua senha.',
  support_input:'Confira os campos e tente novamente.',
  support_candidate:'O teste venceu ou a seleção mudou. Comece de novo.',
  support_probe:'A resposta não confirmou a capacidade esperada deste modelo.',
  support_unavailable:'IA indisponível. O guia e o suporte continuam disponíveis.',
  support_unconfigured:'Configure um modelo antes de ativar a IA.',
  support_limit:'Muitas tentativas. Aguarde e tente novamente.',
  provider_auth:'O provedor não aceitou a chave.',
  provider_balance:'O provedor informou saldo insuficiente.',
  provider_limit:'O provedor está limitando as tentativas.',
  provider_timeout:'O provedor demorou demais para responder.',
  provider_unavailable:'O provedor não respondeu como esperado.',
  guide_unavailable:'O guia não está disponível nesta versão.'
};
const messageFor = error => errors[error?.payload?.error] ?? 'Não foi possível concluir. Tente novamente.';
export function mascotPreference(userId) {
  try { return localStorage.getItem('rma.support.mascot.'+userId) !== 'off'; }
  catch { return true; }
}
export function rememberMascot(userId, on) {
  try { localStorage.setItem('rma.support.mascot.'+userId,on?'on':'off'); } catch {}
}
export default function Support({ preference, onShow, onConfigChanged }) {
  const [settings,setSettings]=useState(null), [error,setError]=useState(''), [downloading,download]=useState(false);
  const [refresh,setRefresh]=useState(0), [guideVersion,setGuideVersion]=useState('');
  useEffect(()=>{
    let alive=true;
    api.supportStatus().then(row=>{if(alive)setSettings(row);}).catch(e=>{if(alive)setError(messageFor(e));});
    return ()=>{alive=false;};
  },[refresh]);
  async function downloadGuide(){
    download(true);setError('');
    try{
      const response=await api.supportGuide();
      if(response.headers.get('content-type')?.split(';')[0]!=='application/pdf') throw new Error('invalid_pdf');
      const file=await response.blob();
      const version=response.headers.get('x-rma-guide-version');
      if(await file.slice(0,5).text()!=='%PDF-')throw new Error('invalid_pdf');
      const url=URL.createObjectURL(file);
      const link=document.createElement('a');link.href=url;link.download=pdfName;
      document.body.append(link);link.click();link.remove();
      setGuideVersion(/^[a-f0-9]{12}$/.test(version??'')?version:'');
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch(e){setError(e.message==='invalid_pdf'?errors.guide_unavailable:messageFor(e));}
    finally{download(false);}
  }
  function changed(row){setSettings(row);onConfigChanged();}
  return (
    <div className="support-page">
      <h1>Soporte</h1>
      <p>Guia, suporte técnico e ajuda para operar a Central Noturna.</p>
      <div className="support-grid">
        <section className="panel support-card">
          <h2>Suporte técnico</h2><p>Wilkin Barbán Rosabal · Desenvolvedor da Central Noturna</p>
          <a className="btn" href="mailto:wilkin.barban@gmail.com">Enviar e-mail ao suporte</a>
          <a className="btn" href="https://wilkinbarban.duckdns.org/" target="_blank" rel="noopener noreferrer">Abrir portfólio profissional</a>
        </section>
        <section className="panel support-card">
          <h2>Guia da Central Noturna</h2><p>Primeiros passos · PDF da versão instalada.{guideVersion && ' Revisão: '+guideVersion}</p>
          <button className="btn" onClick={downloadGuide} disabled={downloading}>{downloading?'Preparando…':'Baixar guia em PDF'}</button>
        </section>
        <section className="panel support-card">
          <h2>Mascote</h2><p>Orientação em português e avisos da Central Noturna, sem alterar seus registros.</p>
          <button type="button" className="btn" onClick={onShow}>{preference?'Mostrar mascote':'Reativar mascote'}</button>
        </section>
      </div>
      {error && <p role="alert">{error} <button className="btn" onClick={()=>{setError('');setRefresh(n=>n+1);}}>Tentar novamente</button></p>}
      {settings && (settings.canManage ? <SupportWizard settings={settings} onChanged={changed}/> :
        <section className="panel support-card" aria-labelledby="support-config-unavailable">
          <h2 id="support-config-unavailable">DeepSeek</h2>
          <p>Configuração do DeepSeek indisponível para esta sessão. Se você administra o painel, entre de novo e, se continuar indisponível, fale com o suporte técnico.</p>
        </section>)}
    </div>
  );
}
function SupportWizard({settings,onChanged}) {
  const [step,setStep]=useState(0), [model,setModel]=useState(''), [models,setModels]=useState([]);
  const [working,setWorking]=useState(false), [error,setError]=useState(''), [action,setAction]=useState('');
  const [proofs,setProofs]=useState({text:false,vision:false});
  async function run(fn){
    setWorking(true);setError('');
    try{await fn();}catch(e){setError(messageFor(e));}finally{setWorking(false);}
  }
  function reset(){setStep(0);setProofs({text:false,vision:false});setModels([]);setModel('');setAction('');}
  function submitSecret(event){
    event.preventDefault();const form=event.currentTarget, values=new FormData(form);
    const body={apiKey:values.get('key'),currentPassword:values.get('password')};
    form.reset();
    run(async()=>{const data=await api.supportCandidate(body);setModels(data.models);setModel(data.models[0]??'');setProofs({text:false,vision:false});setStep(1);});
  }
  function test(kind){
    setProofs(prev=>({...prev,[kind]:false}));
    run(async()=>{await api.supportTest({model,kind});setProofs(prev=>({...prev,[kind]:true}));});
  }
  function configAction(event){
    event.preventDefault();
    const form=event.currentTarget, currentPassword=new FormData(form).get('password');
    form.reset();
    run(async()=>{
      if(action==='remove'){
        await api.supportRemove({currentPassword});
        onChanged({...settings,configured:false,enabled:false,model:null});
      }else onChanged(await api.supportEnabled({enabled:!settings.enabled,currentPassword}));
      reset();
    });
  }
  return (
    <section className="panel support-card support-config" aria-labelledby="support-config-title">
      <h2 id="support-config-title">Configurar DeepSeek</h2>
      <p>{settings.configured?'Chave configurada · '+settings.model:'Nenhuma chave configurada'} · IA {settings.enabled?'ativada':'desativada'}</p>
      {step===0 && !action && <div className="support-actions">
        <button className="btn" disabled={working} onClick={()=>{setError('');setStep(1.5);}}>{settings.configured?'Trocar chave':'Iniciar configuração'}</button>
        {settings.configured && <><button className="btn" disabled={working} onClick={()=>{setError('');setAction('toggle');}}>{settings.enabled?'Desativar IA':'Ativar IA'}</button><button className="btn" disabled={working} onClick={()=>{setError('');setAction('remove');}}>Remover chave</button></>}
      </div>}
      {step===1.5 && <form className="support-form" onSubmit={submitSecret} autoComplete="off">
        <h3>1. Chave de API</h3>
        <label>Nova chave DeepSeek<input name="key" type="password" autoComplete="new-password" minLength={12} maxLength={200} required disabled={working}/></label>
        <label>Senha atual da Central Noturna<input name="password" type="password" autoComplete="current-password" maxLength={200} required disabled={working}/></label>
        <button className="btn btn-primary" disabled={working}>Validar e avançar</button>
      </form>}
      {step===1 && <div className="support-form">
        <h3>2. Conexão e modelos</h3><p>Conexão verificada pelo provedor.</p>
        <label>Modelo<select value={model} disabled={working} onChange={e=>{setModel(e.target.value);setProofs({text:false,vision:false});}}>{models.map(id=><option key={id}>{id}</option>)}</select></label>
        <button className="btn btn-primary" disabled={!model||working} onClick={()=>setStep(2)}>Avançar</button>
      </div>}
      {step===2 && <div className="support-form">
        <h3>3. Testar modelo</h3><p>Os testes usam conteúdo fictício. A visão é necessária para salvar.</p>
        <div className="support-actions">
          <button className="btn" disabled={working} onClick={()=>test('text')}>{proofs.text?'Texto verificado':'Testar texto'}</button>
          <button className="btn" disabled={working} onClick={()=>test('vision')}>{proofs.vision?'Visão verificada':'Testar visão'}</button>
          <button className="btn" disabled={working} onClick={()=>setStep(1)}>Voltar</button>
          <button className="btn btn-primary" disabled={working||!proofs.text||!proofs.vision} onClick={()=>setStep(3)}>Avançar</button>
        </div>
      </div>}
      {step===3 && <div className="support-form">
        <h3>4. Salvar configuração</h3><p>Modelo testado: {model}. A configuração anterior só é substituída ao salvar.</p>
        <button className="btn btn-primary" disabled={working} onClick={()=>run(async()=>{onChanged(await api.supportSave({model}));reset();})}>Salvar configuração</button>
      </div>}
      {action && <form className="support-form" onSubmit={configAction}>
        <p>{action==='remove'?'Remover a credencial e desativar o acesso a DeepSeek?':'Confirmar a alteração da IA para todo o painel?'}</p>
        <label>Senha atual da Central Noturna<input name="password" type="password" autoComplete="current-password" maxLength={200} required disabled={working}/></label>
        <button className="btn btn-primary" disabled={working}>Confirmar</button>
      </form>}
      {(step!==0||action) && <button className="btn" disabled={working} onClick={()=>run(async()=>{if(step!==0)await api.supportCancel();reset();})}>Cancelar</button>}
      {working && <p role="status">Aguarde…</p>}{error && <p role="alert">{error}</p>}
    </section>
  );
}

function MascotArt({mode,direction}) {
  return <svg viewBox="0 0 72 72" width="50" height="50" aria-hidden="true" className="support-gear" data-mode={mode} data-direction={direction||undefined}>
    <g className="support-gear-teeth" fill="#fb923c">
      {[0,45,90,135,180,225,270,315].map(deg=><rect key={deg} x="29" y="4" width="14" height="13" rx="3" transform={'rotate('+deg+' 36 36)'}/>)}
      <circle cx="36" cy="36" r="25"/>
    </g>
    <circle cx="36" cy="36" r="20" fill="#12384a" stroke="#256280" strokeWidth="2"/>
    <g className="support-gear-eyes" fill="#eaf8ff"><g className="support-look"><ellipse cx="29" cy="33" rx="3" ry="4"/><ellipse cx="43" cy="33" rx="3" ry="4"/></g></g>
    <path className="support-wave-arm" d="M56 47 q7 2 10 -6" fill="none" stroke="#fb923c" strokeWidth="4" strokeLinecap="round"/>
    <path d={mode==='thinking'?'M33 44h6':'M30 42q6 8 12 0'} fill="none" stroke="#ffb86e" strokeWidth="2.5" strokeLinecap="round"/>
  </svg>;
}
const bounded = (x,y,w=window.innerWidth,h=window.innerHeight) => [Math.max(8,Math.min(w-76,x)),Math.max(8,Math.min(h-76,y))];
const defaultPos=()=>bounded(window.innerWidth-76,window.innerHeight-76);
function getPosition(id){
  try{
    const p=JSON.parse(localStorage.getItem('rma.support.position.'+id));
    if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))return bounded(...p);
  }catch{}
  return defaultPos();
}
function useOperational(scope,revision,paused){
  const {clientId,contractId,month,entryId}=scope??{};
  const id=clientId&&contractId&&month?JSON.stringify([clientId,contractId,month,entryId??'']):null;
  const [pageVisible,setPageVisible]=useState(()=>document.visibilityState!=='hidden');
  const [snapshot,setSnapshot]=useState(null), [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const update=()=>setPageVisible(document.visibilityState!=='hidden');
    document.addEventListener('visibilitychange',update);
    return ()=>document.removeEventListener('visibilitychange',update);
  },[]);
  useEffect(()=>{
    if(!id||paused||!pageVisible)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy||document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      busy=true;
      try{
        const result=await api.supportOperational({clientId,contractId,month,...(entryId?{entryId}:{})});
        if(active && document.visibilityState!=='hidden')setSnapshot({id,result});
      }catch{if(active)setSnapshot({id,result:null,failed:true});}
      finally{busy=false;}
    };
    const start=setTimeout(load,300), repeat=setInterval(load,60000);
    return ()=>{active=false;clearTimeout(start);clearInterval(repeat);};
  },[id,clientId,contractId,month,entryId,revision,paused,pageVisible,refresh]);
  return {id,result:snapshot?.id===id?snapshot?.result:null,failed:snapshot?.id===id&&snapshot?.failed,pageVisible,reload:()=>setRefresh(n=>n+1)};
}

export function SupportMascot({userId,profileName,module,blocked,onHide,onDisable,configEpoch,scope,revision,reminderGate,onOpenClosing,context,radarGate,onOpenRadar,issue}) {
  const [pos,setPos]=useState(()=>getPosition(userId)), [open,setOpen]=useState(false), [openOptions,setOpenOptions]=useState(0);
  const launcher=useRef(null), start=useRef(null), ignoreClick=useRef(false);
  const advisoryRef=useRef(null), [advisory,setAdvisory]=useState(null);
  const current=useOperational(operationalModules.has(module)?scope:null,revision,blocked);
  const radar=useRadar(revision,blocked||!current.pageVisible,module);
  const [radarNotice,setRadarNotice]=useState(null),[radarError,setRadarError]=useState(false);
  const [guide,setGuide]=useState(null),[pointing,setPointing]=useState(false),[rateGuide,setRateGuide]=useState(null);
  const endGuide=useCallback(()=>setGuide(null),[]);
  const readyGuide=guide&&guide.context===context?guide:null;
  const radarKeys=(radar.items??[]).map(radarKey);
  const radarStamp=JSON.stringify(radarKeys);
  const radarItems=radar.items?.filter(item=>radarNotice?.includes(radarKey(item)))??[];
  const showRadar=module==='overview'&&!blocked&&!open&&current.pageVisible&&radarItems.length>0&&!readyGuide;
  useEffect(()=>{
    if(module!=='overview'||blocked||open||!current.pageVisible||readyGuide||radarStamp==='[]'||!radarGate)return;
    const settle=setTimeout(()=>{
      if(document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      const keys=JSON.parse(radarStamp);
      if(radarGate.offer(keys))setRadarNotice(keys);
    },850);
    return ()=>clearTimeout(settle);
  },[radarStamp,module,blocked,open,current.pageVisible,radarGate,readyGuide]);
  useEffect(()=>{
    if(!showRadar)return;
    const timer=setTimeout(()=>{
      if(!advisoryRef.current?.contains(document.activeElement))setRadarNotice(null);
    },18000);
    return ()=>clearTimeout(timer);
  },[showRadar,radarNotice]);
  useEffect(()=>{
    if(module!=='overview'||blocked||open||!current.pageVisible)setRadarNotice(null);
    if((guide&&guide.context!==context)||blocked)endGuide();
  },[module,blocked,open,current.pageVisible,guide,context,endGuide]);
  function radarOpen(item){
    setRadarNotice(null);
    if(onOpenRadar?.(item)){
      setOpen(false);setRadarError(false);
      setRateGuide(item.code==='rate_expiring'?item:null);
    }
    else {setOpen(true);setRadarError(true);radar.reload();}
  }
  useEffect(()=>{
    if(!rateGuide)return;
    if(blocked||open||!current.pageVisible){setRateGuide(null);return;}
    const expire=setTimeout(()=>setRateGuide(null),2000);
    const look=setInterval(()=>{
      if(module!=='parameters'||scope?.contractId!==rateGuide.contractId||scope?.clientId!==rateGuide.clientId)return;
      if(document.querySelector('[aria-modal="true"]')){setRateGuide(null);return;}
      const id='parameters-rates';
      if(resolveGuideTarget(document.querySelector('main[data-support-screen]'),module,id)){
        setRateGuide(null);setGuide({id,context});
      }
    },100);
    return ()=>{clearTimeout(expire);clearInterval(look);};
  },[rateGuide,blocked,open,current.pageVisible,module,context,scope?.contractId,scope?.clientId]);
  function showGuide(id){
    launcher.current?.focus();
    setGuide({id,context});setOpen(false);
  }
  const code=current.result?.reminder;
  const dedupScope=reminderScope(scope,code);
  const nudge=(!showRadar&&!readyGuide&&!blocked&&!open&&current.pageVisible&&advisory?.id===current.id&&advisory?.code===code)?advisory:null;
  useEffect(()=>{
    if(showRadar||readyGuide||blocked||open||!current.pageVisible||!code||!current.id)return;
    const settle=setTimeout(()=>{
      if(document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      if(reminderGate.offer(dedupScope,code))setAdvisory({id:current.id,code});
    },950);
    return ()=>clearTimeout(settle);
  },[blocked,open,current.pageVisible,current.id,code,dedupScope,reminderGate,showRadar,readyGuide]);
  useEffect(()=>{
    if(!nudge)return;
    const timer=setTimeout(()=>{
      if(!advisoryRef.current?.contains(document.activeElement))setAdvisory(null);
    },14000);
    return ()=>clearTimeout(timer);
  },[nudge]);
  useEffect(()=>{
    if(blocked||!current.pageVisible||open)setAdvisory(null);
  },[blocked,current.pageVisible,open,current.id]);
  useEffect(()=>{
    const move=()=>setPos(p=>bounded(...p));
    window.addEventListener('resize',move);
    return ()=>window.removeEventListener('resize',move);
  },[]);
  useEffect(()=>{
    if(blocked){setOpen(false);setOpenOptions(0);}
  },[blocked]);
  useEffect(()=>{
    if(blocked||(!open))return;
    const onEscape=event=>{
      if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('[aria-modal="true"]'))return;
      setOpen(false);setOpenOptions(0);launcher.current?.focus();
    };
    document.addEventListener('keydown',onEscape);
    return ()=>document.removeEventListener('keydown',onEscape);
  },[blocked,open]);
  function persist(value) {
    setPos(value);
    try{localStorage.setItem('rma.support.position.'+userId,JSON.stringify(value));}catch{}
  }
  function down(event) {
    if(event.button!==0)return;
    ignoreClick.current=false;
    start.current={x:event.clientX,y:event.clientY,pos,id:event.pointerId,moved:false};
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function at(event,finish) {
    const drag=start.current;if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;
    if(drag.moved){
      const value=bounded(drag.pos[0]+dx,drag.pos[1]+dy);
      if(finish){persist(value);ignoreClick.current=true;}else setPos(value);
    }
    if(finish)start.current=null;
  }
  function handleKey(event){
    const steps={ArrowUp:[0,-16],ArrowDown:[0,16],ArrowLeft:[-16,0],ArrowRight:[16,0]};
    if(event.target===launcher.current&&Object.hasOwn(steps,event.key)){
      event.preventDefault();const [x,y]=steps[event.key];persist(bounded(pos[0]+x,pos[1]+y));
    }
  }
  if(blocked)return null;
  return <aside className="rma-mascot" aria-label="Mascote da Central Noturna" style={{left:pos[0],top:pos[1]}} onKeyDown={handleKey}>
    <button type="button" ref={launcher} className="support-launcher" aria-label={open?'Fechar mascote':'Abrir mascote'} aria-expanded={open}
      onPointerDown={down} onPointerMove={e=>at(e,false)} onPointerUp={e=>at(e,true)} onPointerCancel={()=>{start.current=null;ignoreClick.current=false;}}
      onClick={()=>{if(ignoreClick.current){ignoreClick.current=false;return;}endGuide();setOpenOptions(0);setOpen(v=>!v);}}
      onContextMenu={e=>{e.preventDefault();endGuide();setOpenOptions(count=>count+1);setOpen(true);}}>
      <MascotArt mode={pointing&&readyGuide?'pointing':showRadar||nudge?'notice':open?'listening':'idle'} direction={pointing}/>
    </button>
    {readyGuide&&<GuideBeacon key={readyGuide.id} request={readyGuide} module={module} onPoint={setPointing} onDone={endGuide} launcher={launcher}/>}
    {showRadar&&<section className="panel support-nudge" ref={advisoryRef} aria-label="Radar de pendências">
      <strong role="status">Radar de pendências</strong>
      <RadarItems items={radarItems} onOpen={radarOpen}/>
      <button type="button" className="btn" onClick={()=>{setRadarNotice(null);launcher.current?.focus();}}>Fechar radar</button>
    </section>}
    {nudge && <section className="panel support-nudge" ref={advisoryRef} aria-label="Lembrete da mascote">
      <p role="status">{guidanceMessage(nudge.code)}</p>
      <div className="support-actions">
        {canOpenClosing(nudge.code)&&<button className="btn" onClick={()=>{setAdvisory(null);onOpenClosing();}}>Abrir Fechamento</button>}
        <button className="btn" onClick={()=>{setAdvisory(null);launcher.current?.focus();}}>Fechar aviso</button>
      </div>
    </section>}
    {open && <MascotChat key={context+':'+configEpoch} scope={scope} openOptions={openOptions} onHide={onHide} onDisable={onDisable} userId={userId} profileName={profileName} module={module} radar={radar} onOpenRadar={radarOpen} radarError={radarError} onGuide={showGuide} issue={issue} operational={current} hasVisit={Boolean(scope?.entryId)} onOpenClosing={()=>{setOpen(false);onOpenClosing();}} onClose={()=>{setOpen(false);launcher.current?.focus();}}/>}
  </aside>;
}
function MascotChat({userId,profileName,module,scope,openOptions,onHide,onDisable,onClose,onOpenClosing,operational,hasVisit,radar,onOpenRadar,radarError,onGuide,issue}) {
  const [settings,setSettings]=useState(null), [notice,setNotice]=useState(false), [guidance,setGuidance]=useState('');
  const [answer,setAnswer]=useState(''), [problem,setProblem]=useState(''), [busy,setBusy]=useState(false);
  const [operation,setOperation]=useState(''),[tool,setTool]=useState('');
  const [draft,setDraft]=useState(''), [turns,setTurns]=useState([]);
  const [preferences,setPreferences]=useState(Boolean(openOptions));
  const thread=useRef(null), transcript=useRef(null), submitting=useRef(false);
  useEffect(()=>{if(openOptions)setPreferences(true);},[openOptions]);
  useEffect(()=>{if(transcript.current)transcript.current.scrollTop=transcript.current.scrollHeight;},[turns]);
  const [nickname,setNickname]=useState(()=>readMascotName(browserMascotStorage(),userId));
  const [invitation,setInvitation]=useState(false), [editingName,setEditingName]=useState(false);
  const [nameDraft,setNameDraft]=useState(''), [nameError,setNameError]=useState('');
  const nameInput=useRef(null);
  useEffect(()=>{if(editingName)nameInput.current?.focus();},[editingName]);
  useEffect(()=>{
    if(claimNamingInvite(browserMascotStorage(),userId))setInvitation(true);
  },[userId]);
  function beginNaming(){
    setNameDraft(nickname);setNameError('');setEditingName(true);setInvitation(false);
  }
  function saveName(event){
    event.preventDefault();
    const value=normalizeMascotName(nameDraft);
    if(!value){setNameError('Escolha um nome de 2 a 32 caracteres, sem símbolos especiais.');return;}
    if(!saveMascotName(browserMascotStorage(),userId,value)){
      setNameError('Não consegui guardar o nome neste navegador. Você pode tentar de novo.');return;
    }
    setNickname(value);setNameError('');setEditingName(false);
    close.current?.focus();
  }
  const guides=guideOptions(module);
  const close=useRef(null), alive=useRef(true);
  useEffect(()=>{
    alive.current=true;
    close.current?.focus();
    api.supportStatus().then(s=>{if(alive.current)setSettings(s);}).catch(e=>{if(alive.current)setProblem(messageFor(e));});
    api.supportHelp(module).then(r=>{if(alive.current)setGuidance(r.guidance);}).catch(()=>{});
    api.supportNotices().then(n=>{if(alive.current)setNotice(n.hasPending);}).catch(()=>{});
    return ()=>{alive.current=false;};
  },[]);
  async function ask(intent){
    if(submitting.current)return;
    submitting.current=true;setBusy(true);setProblem('');setAnswer('');
    try{const r=await api.supportChat({module,intent});if(alive.current)setAnswer(r.answer);}
    catch(e){if(alive.current)setProblem(messageFor(e));}
    finally{submitting.current=false;if(alive.current)setBusy(false);}
  }
  async function sendQuestion(event){
    event.preventDefault();
    const text=draft.trim();
    if(!text||submitting.current)return;
    submitting.current=true;setBusy(true);setProblem('');setAnswer('');
    try{
      thread.current??=crypto.randomUUID();
      const {clientId,contractId,month,entryId}=scope??{};
      const cleanScope=clientId&&contractId&&month?{clientId,contractId,month,...(entryId?{entryId}:{})}:null;
      const response=await api.supportConversation({module,thread:thread.current,text,...(cleanScope?{scope:cleanScope}:{})});
      if(!alive.current)return;
      setDraft('');
      setTurns(previous=>[...previous.slice(-5),{...response,question:response.protected?'Pergunta omitida por privacidade.':text}]);
    }catch(e){if(alive.current)setProblem(messageFor(e));}
    finally{submitting.current=false;if(alive.current)setBusy(false);}
  }
  const operationCode=operation==='month'?operational.result?.month:operational.result?.visit;
  return <section className="panel support-flyout" aria-labelledby="support-chat-title">
    <div className="support-chat-head"><MascotArt mode={busy?'thinking':answer||turns.length?'answer':notice?'notice':'listening'}/><h2 id="support-chat-title">Conversa com a mascote</h2><button ref={close} className="btn" onClick={onClose}>Fechar</button></div>
    <p className="support-greeting">{mascotGreeting(profileName,nickname)}</p>
    {turns.length>0&&<div className="support-transcript" ref={transcript} role="log" aria-label="Respostas da mascote" tabIndex={0}>
      {turns.map((turn,index)=><article key={index}>
        <p className="support-question"><strong>Você:</strong> {turn.question}</p>
        <div className="support-answer"><p>{guidanceMessage(turn.operation)??turn.answer}</p>
        {turn.reason==='provider'&&<small>O modelo não respondeu como esperado. Usei a orientação local.</small>}
        {turn.offerGuide&&<small>Se quiser, pergunte «Onde fica?».</small>}
        {turn.guide&&guides.some(option=>option.id===turn.guide)&&
          <button type="button" className="btn" onClick={()=>onGuide(turn.guide)}>Mostrar {guides.find(option=>option.id===turn.guide).label}</button>}
        </div>
      </article>)}
    </div>}
    <form className="support-form support-conversation" onSubmit={sendQuestion}>
      <label>Sua pergunta<textarea rows={2} maxLength={600} value={draft} onChange={event=>setDraft(event.target.value)} readOnly={busy} placeholder="Ex.: Como abro o PDF do fechamento?"/></label>
      <small>Use perguntas sem dados de clientes, senhas ou comprovantes.</small>
      <button type="submit" className="btn btn-primary" disabled={busy||!draft.trim()}>Enviar pergunta</button>
    </form>
    <div className="support-actions">
      <button type="button" className="btn" aria-expanded={preferences} onClick={()=>setPreferences(value=>!value)}>Opções da mascote</button>
    </div>
    {preferences&&<div className="support-actions" aria-label="Preferências da mascote">
      <button type="button" className="btn" onClick={onHide}>Ocultar nesta sessão</button>
      <button type="button" className="btn" onClick={onDisable}>Desativar para mim</button>
      {!invitation&&!editingName&&<button type="button" className="btn support-name-action" onClick={beginNaming}>{nickname?'Trocar meu nome':'Me dar um nome'}</button>}
    </div>}
    {editingName ? <form className="support-form" onSubmit={saveName}>
      <label>Nome da mascote<input ref={nameInput} value={nameDraft} onChange={event=>{setNameDraft(event.target.value);setNameError('');}} maxLength={32} autoComplete="off" aria-invalid={Boolean(nameError)} /></label>
      {nameError&&<p role="alert">{nameError}</p>}
      <div className="support-actions">
        <button type="submit" className="btn btn-primary">Guardar nome</button>
        <button type="button" className="btn" onClick={()=>{setEditingName(false);close.current?.focus();}}>Cancelar</button>
      </div>
    </form> : invitation && !nickname ?
      <div className="support-answer">
        <p>Ainda não tenho nome. Quando quiser, você me dá um?</p>
        <div className="support-actions">
          <button type="button" className="btn" onClick={beginNaming}>Escolher nome</button>
          <button type="button" className="btn" onClick={()=>{setInvitation(false);close.current?.focus();}}>Agora não</button>
        </div>
      </div> : null}
    <div className="support-actions" aria-label="Ferramentas da mascote">
      <button type="button" className="btn" aria-expanded={tool==='radar'} onClick={()=>setTool(tool==='radar'?'':'radar')}>Radar de pendências</button>
      {guides.length>0&&<button type="button" className="btn" aria-expanded={tool==='guide'} onClick={()=>setTool(tool==='guide'?'':'guide')}>Mostre onde</button>}
      <button type="button" className="btn" aria-expanded={tool==='diagnosis'} onClick={()=>setTool(tool==='diagnosis'?'':'diagnosis')}>Diagnóstico de PDF e fotos</button>
    </div>
    {(tool==='radar'||radarError)&&<div className="support-answer">
      {radarError&&<p role="status">Este contexto já não está disponível. Confira a lista atualizada.</p>}
      {radar.failed?<><p>Não foi possível consultar o radar.</p><button type="button" className="btn" onClick={radar.reload}>Tentar novamente</button></>:
        !radar.items?<p role="status">Verificando pendências…</p>:radar.items.length?<RadarItems items={radar.items} onOpen={onOpenRadar}/>:<p>Nenhuma pendência detectada pelo radar.</p>}
    </div>}
    {tool==='guide'&&<div className="support-actions">{guides.map(option=><button type="button" className="btn" key={option.id} onClick={()=>onGuide(option.id)}>Localizar «{option.label}»</button>)}</div>}
    {tool==='diagnosis'&&<SupportDiagnosis key={issue?.at??'empty'} issue={issue}/>}
    {notice && <p>Há avisos pendentes. Consulte o sino de Notificações no painel.</p>}
    {operationalModules.has(module) && <div className="support-actions" aria-label="Consultas da operação">
      <button className="btn" onClick={()=>setOperation('month')}>O que falta neste mês?</button>
      {module==='entries'&&<button className="btn" onClick={()=>setOperation('visit')}>Por que não consigo editar ou anexar fotos?</button>}
    </div>}
    {operation && <div className="support-answer">
      <p role="status">{guidanceMessage(operationCode)??(!operational.id?'Selecione cliente, contrato e mês.':operation==='visit'&&!hasVisit?'Selecione o lançamento pelos botões Editar ou Peças para verificar a situação.':operational.failed?'Não foi possível verificar este contexto.':'Verificando a situação…')}</p>
      {canOpenClosing(operationCode)&&<button className="btn" onClick={onOpenClosing}>Abrir Fechamento</button>}
      {operational.failed&&<button className="btn" onClick={operational.reload}>Tentar novamente</button>}
    </div>}
    {settings?.enabled ? <>
      <p>O que você quer entender sobre esta tela?</p>
      <div className="support-actions"><button className="btn" disabled={busy} onClick={()=>ask('workflow')}>Como começo?</button><button className="btn" disabled={busy} onClick={()=>ask('rules')}>O que devo conferir?</button><button className="btn" disabled={busy} onClick={()=>ask('image')}>Ler imagem de demonstração</button></div>
    </>:<p>{settings?'IA desativada ou indisponível. Pergunte sobre o fluxo da tela ou use as ferramentas locais.':'Verificando disponibilidade…'}</p>}
    {busy&&<p role="status">Preparando orientação…</p>}
    {problem&&<p role="alert">{problem}</p>}
    {guidance&&(!settings?.enabled||problem)&&<p className="support-answer">{guidance}</p>}
    {answer&&<p className="support-answer" role="status">{answer}</p>}
  </section>;
}
