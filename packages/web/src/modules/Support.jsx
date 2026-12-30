import { attemptGuideNavigation, controlReply, guideEntry, interpretControlQuestion, navigationModule, operationalControl, paymentNavigationMessage } from './support-controls.mjs';
import { MascotArt } from './SupportMascotArt.jsx';
import { conversationOrigin } from './support-chat-origin.mjs';
import { brl } from '../format.js';
import { allProbesVerified, emptyProbes, probeResult, probeSpecs } from './support-probes.mjs';
import { GuideBeacon, RadarItems, useRadar } from './SupportTools.jsx';
import { guideOptions, inspectGuideTarget, issueMessage, radarBlocking, radarKey, resolveGuideTarget } from './support-assistance.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { chatPlacement, clampLauncherPosition, nudgePlacement, resizeLauncherPosition, restoreLauncherPosition, serializeLauncherPosition } from './support-placement.mjs';
import { aiIsAvailable, browserMascotStorage, claimNamingInvite, clearMascotName, mascotDisplayName, mascotGreeting, namingInviteDue, normalizeMascotName, readMascotName, saveMascotName } from './support-identity.mjs';
import { canOpenClosing, guidanceMessage, operationalModules, reminderScope } from './support-reminders.mjs';
import { createTutorialGate, parseTutorialCommand, stepAfter, tutorialDismissKey, tutorialScripts } from './support-tutorial.mjs';
import { parseAskCommand } from './support-commands.mjs';
import { appReleaseCard } from './support-app-release.mjs';
import { canPlayIdle, IDLE_ENTER_MS, IDLE_EXIT_MS, nextIdleDelayMs, pickIdleAct } from './support-mascot-idle.mjs';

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
  provider_request:'O DeepSeek recusou o formato desta solicitação.',
  provider_limit:'O provedor está limitando as tentativas.',
  provider_timeout:'O provedor demorou demais para responder.',
  provider_unavailable:'O provedor não respondeu como esperado.',
  guide_unavailable:'O guia não está disponível nesta versão.'
};
// R8-OBS-11: a network failure without a code is not the generic failure.
const messageFor = error => errors[error?.payload?.error] ??
  ((error instanceof TypeError || (!error?.status && !error?.payload)) && error?.message !== 'invalid_pdf'
    ? 'Sem conexão com o servidor. Confira a rede e tente novamente; seu texto continua no campo.'
    : 'Não foi possível concluir. Tente novamente.');
export function mascotPreference(userId) {
  try { return localStorage.getItem('rma.support.mascot.'+userId) !== 'off'; }
  catch { return true; }
}
export function rememberMascot(userId, on) {
  try { localStorage.setItem('rma.support.mascot.'+userId,on?'on':'off'); } catch {}
}
function AndroidAppCard(){
  const [card,setCard]=useState(null), [failed,setFailed]=useState(false), [attempt,setAttempt]=useState(0), [notesOpen,setNotesOpen]=useState(false);
  useEffect(()=>{
    let alive=true;
    api.appLatestRelease()
      .then(release=>{ if(alive){ setCard(appReleaseCard(release)); setFailed(false); } })
      .catch(()=>{ if(alive) setFailed(true); });
    return ()=>{ alive=false; };
  },[attempt]);
  return (
    <section className="panel support-card" aria-labelledby="support-android-title">
      <h2 id="support-android-title">Aplicativo Android</h2>
      {card?.available ? <>
        <p><strong>Central Noturna · {card.versionLabel}</strong>{card.publishedLabel && <> · Publicado em {card.publishedLabel}</>}{card.sizeLabel && <> · {card.sizeLabel}</>}</p>
        <p>Instale no celular Android para registrar visitas, peças e fechamentos fora do computador. É o mesmo painel: o que você faz no aplicativo aparece aqui, e o que faz aqui aparece no aplicativo.</p>
        <a data-support-target="support-android-download" className="btn btn-primary" href={card.downloadUrl} download>Baixar aplicativo Android</a>
        {card.noteLines.length>0 && <>
          <button data-support-target="support-android-notes" type="button" className="btn" aria-expanded={notesOpen} onClick={()=>setNotesOpen(open=>!open)}>{notesOpen?'Ocultar novidades':'Ver novidades'}</button>
          {notesOpen && <ul className="support-app-notes">{card.noteLines.map((line,index)=><li key={index}>{line}</li>)}</ul>}
        </>}
        <p>Ao abrir o arquivo baixado, o Android pode pedir sua permissão para instalar aplicativos vindos do navegador. Depois de instalado, entre com o mesmo e-mail e a mesma senha do painel.</p>
      </> : failed ? <>
        <p>Não foi possível verificar a versão do aplicativo agora. Confira a conexão e tente novamente.</p>
        <button data-support-target="support-android-retry" type="button" className="btn" onClick={()=>{setCard(null);setFailed(false);setAttempt(value=>value+1);}}>Tentar novamente</button>
      </> : card ? <>
        <p><strong>Em breve:</strong> a primeira versão está em preparação.</p>
        <p>Quando ela for publicada, este cartão vai mostrar a versão e o botão de download do aplicativo Android da Central Noturna — sempre a versão mais nova, servida por este painel.</p>
        <button data-support-target="support-android-download" type="button" className="btn" disabled>Baixar aplicativo Android</button>
      </> : <p>Verificando a versão do aplicativo…</p>}
    </section>
  );
}
export default function Support({ userId, preference, onToggle, settings, onConfigChanged, settingsError, reloadSettings }) {
  const [error,setError]=useState(''), [downloading,download]=useState(false), [guideVersion,setGuideVersion]=useState('');
  const [helpOpen,setHelpOpen]=useState(false);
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
  return (
    <div className="support-page">
      <div className="module-head">
        <h1>Suporte</h1>
        {/* R8-OBS-13: Suporte was the only module without an Ajuda button. */}
        <button data-support-target="global-help" type="button" className="btn" aria-expanded={helpOpen} onClick={()=>setHelpOpen(open=>!open)}>Ajuda</button>
      </div>
      <p>Guia, suporte técnico e ajuda para operar a Central Noturna.</p>
      {helpOpen && <section className="panel support-card support-help" aria-label="Ajuda do módulo Suporte">
        <h2>Como usar esta tela</h2>
        <p>Baixe o guia em PDF, baixe o aplicativo Android quando ele estiver publicado, fale com o suporte técnico, ative ou oculte a mascote e dê um nome a ela. A mascote, o guia local e o tutorial funcionam sem IA; o DeepSeek só é necessário para o modo livre do chat. Quem administra o painel configura o provedor no cartão Configurar DeepSeek.</p>
        <button data-support-explain="mascot-tutorial-open" type="button" className="btn" onClick={()=>{setHelpOpen(false);window.dispatchEvent(new CustomEvent('rma-support-tutorial'));}}>Ver tutorial guiado</button>
      </section>}
      <div className="support-grid">
        <section className="panel support-card">
          <h2>Suporte técnico</h2><p>Wilkin Barbán Rosabal · Desenvolvedor da Central Noturna</p>
          <a data-support-target="support-email" className="btn" href="mailto:wilkin.barban@gmail.com">Enviar e-mail ao suporte</a>
          <a data-support-target="support-portfolio" className="btn" href="https://wilkinbarban.duckdns.org/" target="_blank" rel="noopener noreferrer">Abrir portfólio profissional</a>
        </section>
        <section className="panel support-card">
          <h2>Guia da Central Noturna</h2><p>Primeiros passos · PDF da versão instalada.{guideVersion && ' Revisão: '+guideVersion}</p>
          <button data-support-target="support-guide-pdf" className="btn btn-primary" onClick={downloadGuide} disabled={downloading}>{downloading?'Preparando…':'Baixar guia em PDF'}</button>
        </section>
        <MascotPreferences key={userId} userId={userId} aiAvailable={aiIsAvailable(settings)} visible={preference}
          onToggle={onToggle} configured={settings?.configured} loading={!settings&&!settingsError} unavailable={Boolean(settingsError)} />
        <AndroidAppCard />
        {settings && (settings.canManage ? <SupportWizard settings={settings} onChanged={onConfigChanged}/> :
          <section className="panel support-card support-card-wide" aria-labelledby="support-config-unavailable">
            <h2 id="support-config-unavailable">DeepSeek</h2>
            <p>Configuração do DeepSeek indisponível para esta sessão. Se você administra o painel, entre de novo e, se continuar indisponível, fale com o suporte técnico.</p>
          </section>)}
      </div>
      {error && <p className="inline-message inline-message--danger" role="alert">{error}</p>}
      {settingsError && <p className="inline-message inline-message--danger" role="alert">Não foi possível verificar a configuração do DeepSeek. A mascote, o guia local e o tutorial continuam disponíveis; só o modo livre com IA pode ficar indisponível. <button data-support-target="support-retry" className="btn" onClick={reloadSettings}>Tentar novamente</button></p>}
    </div>
  );
}
function SupportPrompt(){
  const [state,setState]=useState({content:'',version:0,customized:false});
  const [versions,setVersions]=useState([]);
  const [versionsFailed,setVersionsFailed]=useState(false), [versionsAttempt,setVersionsAttempt]=useState(0);
  const [password,setPassword]=useState(''), [working,setWorking]=useState(false);
  const [error,setError]=useState(''), [saved,setSaved]=useState('');
  const [trial,setTrial]=useState(null), [trialError,setTrialError]=useState('');
  const loadVersions=()=>setVersionsAttempt(value=>value+1);
  useEffect(()=>{
    let live=true;
    api.supportPrompt().then(data=>{if(live&&data&&typeof data==='object')setState(previous=>({...previous,...data}));}).catch(()=>{if(live)setError('Não foi possível carregar as instruções.');});
    return ()=>{live=false;};
  },[]);
  useEffect(()=>{
    let live=true;
    setVersionsFailed(false);
    api.supportPromptHistory()
      .then(data=>{if(live&&Array.isArray(data?.versions))setVersions(data.versions);})
      .catch(()=>{if(live)setVersionsFailed(true);});
    return ()=>{live=false;};
  },[versionsAttempt]);
  async function submit(event){
    event.preventDefault();
    if(working)return;
    setWorking(true);setError('');setSaved('');
    try{
      const data=await api.supportPromptSave({currentPassword:password,content:state.content});
      setState(previous=>({...previous,...data}));
      setPassword('');
      setSaved(`Versão ${data.version} salva.`);
      loadVersions();
    }catch(e){setError(messageFor(e));}
    finally{setWorking(false);}
  }
  async function test(){
    if(working)return;
    setWorking(true);setError('');setTrialError('');setSaved('');setTrial(null);
    try{const data=await api.supportPromptTest({content:state.content});setTrial({verdict:data.verdict,diagnostic:data.diagnostic,preview:data.preview,classification:data.classification});}
    catch(e){const status=e?.status??e?.response?.status;setTrialError(status===502||status===503?'O provedor não respondeu. A versão ativa não foi alterada.':messageFor(e));}
    finally{setWorking(false);}
  }
  async function restore(version){
    if(working)return;
    setWorking(true);setError('');setSaved('');
    try{
      const data=await api.supportPromptRestore({version,currentPassword:password});
      setState(data);setPassword('');
      setSaved(`Versão ${version} restaurada como versão ${data.version}.`);
      loadVersions();
    }catch(e){setError(messageFor(e));}
    finally{setWorking(false);}
  }
  return <form className="support-form support-prompt" onSubmit={submit} autoComplete="off">
    <h3>Instruções da mascote</h3>
    <p>Estas instruções definem o papel e o enquadramento do modelo, antes das regras fixas de segurança. Elas não controlam o texto que o operador vê: a resposta visível é redigida pelo sistema com os fatos do painel.</p>
    <label>Instruções<textarea rows={6} maxLength={4000} value={state.content} onChange={event=>setState(previous=>({...previous,content:event.target.value}))} disabled={working}/></label>
    <label>Senha atual da Central Noturna<input name="password" type="password" autoComplete="current-password" maxLength={200} required value={password} onChange={event=>setPassword(event.target.value)} disabled={working}/></label>
    <div className="support-actions">
      <button data-support-target="support-prompt-test" type="button" className="btn" onClick={test} disabled={working||state.content.trim().length<20}>Testar sem salvar</button>
      <button data-support-target="support-prompt-save" type="submit" className="btn btn-primary" disabled={working||state.content.trim().length<20}>Salvar instruções</button>
    </div>
    <small>{state.customized?`Personalizada · versão ${state.version}`:'Usando o texto padrão.'}</small>
    {saved&&<p className="inline-message inline-message--success" role="status">{saved}</p>}{error&&<p className="inline-message inline-message--danger" role="alert">{error}</p>}
    {trial&&<div className={`support-prompt-trial ${trial.verdict==='approved'?'is-approved':'is-rejected'}`} data-support-target="support-prompt-trial" role="status">
      <strong>{trial.verdict==='approved'?'Teste aprovado pela validação':'Teste rejeitado pela validação'}</strong>
      {trial.verdict==='approved'?<p>{trial.preview}</p>:<p>{trial.diagnostic}</p>}
      <small>{trial.verdict==='approved'?'Prévia redigida pelo sistema a partir da classificação e dos fatos do painel.':'Resposta do servidor. Nenhum texto do provedor é mostrado ao operador.'}</small>
    </div>}
    {trialError&&<p className="inline-message inline-message--danger" role="alert">{trialError}</p>}
    {(versions.length>0||versionsFailed)&&<section className="support-prompt-history" aria-labelledby="support-prompt-history">
      <h4 id="support-prompt-history">Versões anteriores</h4>
      {versionsFailed&&<p className="inline-message inline-message--danger" role="alert">Não foi possível carregar as versões anteriores. <button data-support-target="global-retry" type="button" className="btn" onClick={loadVersions}>Tentar novamente</button></p>}
      {versions.length>0&&<ul>{versions.map(version=><li key={version.version}>
        <span>Versão {version.version} · {new Date(version.updatedAt).toLocaleString('pt-BR')}</span>
        <button data-support-target="support-prompt-draft" data-support-version={version.version} type="button" className="btn" onClick={()=>setState(previous=>({...previous,content:version.content}))} disabled={working}>Carregar como rascunho</button>
        <button data-support-target="support-prompt-restore" data-support-version={version.version} type="button" className="btn" onClick={()=>restore(version.version)} disabled={working||!password}>Restaurar</button>
      </li>)}</ul>}
      {versions.length>0&&<small>Restaurar usa sua senha atual e cria uma versão nova, sem apagar o histórico.</small>}
    </section>}
  </form>;
}
function SupportWizard({settings,onChanged}) {
  const [step,setStep]=useState(0), [model,setModel]=useState(''), [models,setModels]=useState([]);
  const [working,setWorking]=useState(false), [error,setError]=useState(''), [action,setAction]=useState('');
  const [proofs,setProofs]=useState(emptyProbes);
  async function run(fn){
    setWorking(true);setError('');
    try{await fn();}catch(e){setError(messageFor(e));}finally{setWorking(false);}
  }
  function reset(){setStep(0);setProofs(emptyProbes());setModels([]);setModel('');setAction('');}
  function submitSecret(event){
    event.preventDefault();const form=event.currentTarget, values=new FormData(form);
    const body={apiKey:values.get('key'),currentPassword:values.get('password')};
    form.reset();
    run(async()=>{const data=await api.supportCandidate(body);setModels(data.models);setModel(data.models[0]??'');setProofs(emptyProbes());setStep(1);});
  }
  async function test(kind){
    if(working)return;
    setWorking(true);setError('');
    setProofs(prev=>({...prev,[kind]:{status:'pending'}}));
    try{
      const payload=await api.supportTest({model,kind});
      const result=probeResult(kind,payload);
      setProofs(prev=>({...prev,[kind]:result.status==='success'?result:{...result,message:'O servidor não confirmou o resultado. Tente novamente.'}}));
    }catch(e){
      const result=probeResult(kind,e?.payload);
      const code=e?.payload?.error;
      const message=code==='provider_request'&&kind==='vision'?'O DeepSeek recusou a solicitação com imagem. Confira se o modelo selecionado aceita imagens.':
        code==='support_probe'&&!result.answer?'O modelo respondeu, mas a resposta não foi reconhecida neste teste.':messageFor(e);
      // A lost or expired candidate invalidates both proofs, not just the last button.
      setProofs(prev=>({...((code==='support_candidate'||code==='support_forbidden')?emptyProbes():prev),[kind]:{...result,message}}));
    }finally{setWorking(false);}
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
    <section className="panel support-card support-config support-card-wide" aria-labelledby="support-config-title">
      <h2 id="support-config-title">Configurar DeepSeek</h2>
      <p>{settings.configured?'Chave configurada':'Nenhuma chave configurada'}{' · IA '}{settings.enabled?'ativada':'desativada'}{settings.configured&&settings.model?<small className="block text-muted">Modelo: {settings.model}</small>:null}</p>
      {step===0 && !action && <div className="support-actions">
        <button data-support-target={settings.configured?'support-key':'support-config'} className="btn" disabled={working} onClick={()=>{setError('');setStep(1.5);}}>{settings.configured?'Trocar chave':'Iniciar configuração'}</button>
        {settings.configured && <><button data-support-target={settings.enabled?'support-ai-off':'support-ai-on'} className="btn" disabled={working} onClick={()=>{setError('');setAction('toggle');}}>{settings.enabled?'Desativar IA':'Ativar IA'}</button><button data-support-explain="support-remove-key" className="btn btn-danger" disabled={working} onClick={()=>{setError('');setAction('remove');}}>Remover chave</button></>}
      </div>}
      {step===1.5 && <form className="support-form" onSubmit={submitSecret} autoComplete="off">
        <h3>1. Chave de API</h3>
        <label>Nova chave DeepSeek<input name="key" type="password" autoComplete="new-password" minLength={12} maxLength={200} required disabled={working}/></label>
        <label>Senha atual da Central Noturna<input name="password" type="password" autoComplete="current-password" maxLength={200} required disabled={working}/></label>
        <button data-support-target="support-validate-key" className="btn btn-primary" disabled={working}>Validar e avançar</button>
      </form>}
      {step===1 && <div className="support-form">
        <h3>2. Conexão e modelos</h3><p>Conexão verificada pelo provedor.</p>
        <label>Modelo<select value={model} disabled={working} onChange={e=>{setModel(e.target.value);setProofs(emptyProbes());}}>{models.map(id=><option key={id}>{id}</option>)}</select></label>
        <button data-support-target="support-next-model" className="btn btn-primary" disabled={!model||working} onClick={()=>setStep(2)}>Avançar</button>
      </div>}
      {step===2 && <div className="support-form">
        <h3>3. Testar modelo</h3>
        <p>Modelo: <strong>{model}</strong>. Os dois testes usam dados fictícios e precisam ser aprovados para avançar.</p>
        <div className="support-probes">
          <section className="support-probe" aria-labelledby="support-probe-text">
            <h4 id="support-probe-text">Texto</h4>
            <p>O modelo recebe uma pergunta simples. Resposta esperada: <strong>OK</strong>.</p>
            <button data-support-target="support-probe-text" type="button" className="btn" disabled={working} onClick={()=>test('text')}>{proofs.text?'Testar texto novamente':'Testar texto'}</button>
            <ProbeResult kind="text" result={proofs.text} />
          </section>
          <section className="support-probe" aria-labelledby="support-probe-vision">
            <h4 id="support-probe-vision">Visão</h4>
            <p>O modelo recebe uma imagem de teste e identifica o quadrado central. Resposta esperada: <strong>AZUL</strong>.</p>
            <button data-support-target="support-probe-vision" type="button" className="btn" disabled={working} onClick={()=>test('vision')}>{proofs.vision?'Testar visão novamente':'Testar visão'}</button>
            <ProbeResult kind="vision" result={proofs.vision} />
          </section>
        </div>
        <div className="support-actions">
          <button data-support-target="support-back-model" type="button" className="btn" disabled={working} onClick={()=>setStep(1)}>Voltar</button>
          <button data-support-target="support-next-tests" type="button" className="btn btn-primary" disabled={working||!allProbesVerified(proofs)} onClick={()=>setStep(3)}>Avançar</button>
        </div>
      </div>}
      {step===3 && <div className="support-form">
        <h3>4. Salvar configuração</h3><p>Modelo testado: {model}. A configuração anterior só é substituída ao salvar.</p>
        <button data-support-target="support-config-save" className="btn btn-primary" disabled={working} onClick={()=>run(async()=>{onChanged(await api.supportSave({model}));reset();})}>Salvar configuração</button>
      </div>}
      {action && <form className="support-form" onSubmit={configAction}>
        <p>{action==='remove'?'Remover a credencial e desativar o acesso a DeepSeek?':'Confirmar a alteração da IA para todo o painel?'}</p>
        <label>Senha atual da Central Noturna<input name="password" type="password" autoComplete="current-password" maxLength={200} required disabled={working}/></label>
        <button data-support-explain="support-confirm" className="btn btn-primary" disabled={working}>Confirmar</button>
      </form>}
      {(step!==0||action) && <button data-support-target="support-cancel" className="btn" disabled={working} onClick={()=>run(async()=>{if(step!==0)await api.supportCancel();reset();})}>Cancelar</button>}
      <SupportPrompt/>
      {working && step!==2 && <p className="inline-message inline-message--info" role="status">Aguarde…</p>}{error && <p className="inline-message inline-message--danger" role="alert">{error}</p>}
    </section>
  );
}

function ProbeResult({kind,result}) {
  const label=probeSpecs[kind].label;
  return <>
    <p className="support-probe-result" data-result={result?.status??'idle'} role="status" aria-atomic="true">
      {!result?'Aguardando teste.':result.status==='pending'?'Testando '+label.toLowerCase()+' no DeepSeek…':
        result.status==='success'?<><MascotArt mode="success"/><strong>{label}: teste aprovado.</strong> Resposta do modelo: <code>{result.answer}</code>.</>:null}
    </p>
    {result?.status==='error'&&<p className="support-probe-result" data-result="error" role="alert">
      <strong>{label}: teste não aprovado.</strong> {result.message}
      {result.answer&&<> Resposta do modelo: <code>{result.answer}</code>.</>}
    </p>}
  </>;
}

const windowViewport=()=>({width:window.innerWidth,height:window.innerHeight});
const bounded=(x,y)=>clampLauncherPosition([x,y],windowViewport());
// A saved position is a dragged (custom) one; no saved position means the
// default corner home, which re-anchors on resize instead of being clamped
// into the middle of the screen by the old absolute coordinates.
function getPosition(id){
  try{return restoreLauncherPosition(JSON.parse(localStorage.getItem('rma.support.position.'+id)),windowViewport());}
  catch{return restoreLauncherPosition(null,windowViewport());}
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

export function SupportMascot({userId,profileName,module,blocked,onOpenSupport,onNavigate,navigationBlocked,configEpoch,scope,revision,reminderGate,onOpenClosing,context,issue,onUnavailable,radarGate,onOpenRadar,clients=[],aiAvailable,statusError,idleRandom,idleDelayMs}) {
  const [chatGesture,setChatGesture]=useState(null);
  const [initialPosition]=useState(()=>getPosition(userId));
  const [pos,setPos]=useState(initialPosition.pos), [open,setOpen]=useState(false);
  const customPosition=useRef(initialPosition.custom), lastViewport=useRef(windowViewport());
  const launcher=useRef(null), start=useRef(null), ignoreClick=useRef(false);
  const advisoryRef=useRef(null), [advisory,setAdvisory]=useState(null);
  const current=useOperational(operationalModules.has(module)?scope:null,revision,blocked);
  const radar=useRadar(revision,blocked||!current.pageVisible,module);
  const [radarNotice,setRadarNotice]=useState(null);
  // Santa Clara H5: the radar arrives collapsed to a badge and only opens when the operator
  // taps it — the auto-opened panel used to cover the «Fechamento assistido» card on arrival.
  const [radarExpanded,setRadarExpanded]=useState(false);
  // A blocking pendency is announced in full on arrival even with the radar
  // collapsed (correction 29/12/2026); dismissing it folds it to the badge.
  const [radarBlockDismissed,setRadarBlockDismissed]=useState(false);
  useEffect(()=>{if(!radarNotice){setRadarExpanded(false);setRadarBlockDismissed(false);}},[radarNotice]);
  // Armed whenever the operator is away from Visão geral, so coming back
  // through the menu re-offers the whole current radar (post-#52 H2). It
  // is only spent by an offer that actually lands: the radar data may
  // still be loading when the module first changes.
  const radarArrival=useRef(false);
  useEffect(()=>{if(module!=='overview')radarArrival.current=true;},[module]);
  const [guide,setGuide]=useState(null),[dock,setDock]=useState(null),[rateGuide,setRateGuide]=useState(null);
  const [manualMotion,setManualMotion]=useState(false);
  const [idleShow,setIdleShow]=useState(null), [idleCycle,setIdleCycle]=useState(0);
  const idleShowRef=useRef(null), idleExitTimer=useRef(null);
  const [dragging,setDragging]=useState(false), [hovered,setHovered]=useState(false), [focused,setFocused]=useState(false);
  const lastIdleAct=useRef(null);
  const [tutorial,setTutorial]=useState(null), [tutorialNotice,setTutorialNotice]=useState('');
  const [tutorialPos,setTutorialPos]=useState(null);
  const [tutorialNudge,setTutorialNudge]=useState(null);
  const tutorialSeen=useRef(new Set()), tutorialGate=useRef(null);
  if(!tutorialGate.current){
    let storage=null; try{storage=window.sessionStorage;}catch{}
    tutorialGate.current=createTutorialGate({storage,key:tutorialDismissKey(userId)});
  }
  // R8-H03: chat history/draft/thread live here, above the chat and above any
  // session/context notice, so closing, guiding, changing module/scope or a
  // banner never destroys them.
  const [chatDraft,setChatDraft]=useState(''), [chatTurns,setChatTurns]=useState([]);
  const [chatProblem,setChatProblem]=useState('');
  const chatThread=useRef(null), chatSpeech=useRef(0), chatLastControl=useRef(null);
  const [viewportSize,setViewportSize]=useState(()=>({left:0,top:0,width:window.innerWidth,height:window.innerHeight}));
  const [radarFailureDismissed,setRadarFailureDismissed]=useState(false);
  const tutorialPanel=useRef(null);
  const nickname=readMascotName(browserMascotStorage(),userId);
  const aimGuide=useCallback(next=>{
    setDock(prev=>prev?.x===next?.x&&prev?.y===next?.y&&prev?.hidden===next?.hidden&&prev?.direction===next?.direction&&prev?.pointX===next?.pointX&&prev?.pointY===next?.pointY&&prev?.width===next?.width&&prev?.height===next?.height?prev:next);
    if(next)setManualMotion(false);
  },[]);
  const endGuide=useCallback(()=>{setGuide(null);setDock(null);},[]);
  function cancelTutorial(notice){
    setTutorial(null);endGuide();
    if(notice)setTutorialNotice(notice);
  }
  function aimTutorial(step,targetModule){
    // Always hand the step to the beacon: it waits for conditional controls,
    // points at the first row control and at disabled controls, and keeps
    // pointing for the whole step instead of giving up at the first check.
    if(step?.target)setGuide({id:step.target,context,source:'tutorial',wait:true,persistent:true});
    else endGuide();
  }
  function startTutorial(targetModule){
    const steps=tutorialScripts[targetModule]??[];
    if(!steps.length)return false;
    setTutorial({module:targetModule,context,steps,index:0});setTutorialPos(null);
    setTutorialNotice('');setOpen(false);setTutorialNudge(null);tutorialSeen.current.add(targetModule);
    aimTutorial(steps[0],targetModule);
    return true;
  }
  function startTutorialDrag(event){
    if(event.button!==0)return;
    const panel=event.currentTarget.closest('.support-tutorial');
    if(!panel)return;
    const rect=panel.getBoundingClientRect();
    const dx=event.clientX-rect.left, dy=event.clientY-rect.top;
    const move=next=>setTutorialPos({
      x:Math.max(8,Math.min(window.innerWidth-panel.offsetWidth-8,next.clientX-dx)),
      y:Math.max(8,Math.min(window.innerHeight-panel.offsetHeight-8,next.clientY-dy))
    });
    const stop=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',stop);document.removeEventListener('pointercancel',stop);};
    document.addEventListener('pointermove',move);
    document.addEventListener('pointerup',stop);
    document.addEventListener('pointercancel',stop);
    event.preventDefault();
  }
  function moveTutorial(direction){
    if(!tutorial)return;
    const next=stepAfter(tutorial.index,direction,tutorial.steps.length);
    if(next===null){
      if(direction>0){setTutorial(null);endGuide();setTutorialNotice('Tutorial concluído.');}
      return;
    }
    setTutorial({...tutorial,index:next});
    aimTutorial(tutorial.steps[next],tutorial.module);
  }
  const readyGuide=guide&&guide.context===context?guide:null;
  const tutorialStep=tutorial?.steps[tutorial.index];
  const tutorialPointing=Boolean(tutorialStep?.target&&readyGuide?.id===tutorialStep.target&&dock?.direction);
  const aim=readyGuide?dock:null;
  const layout=aim&&!aim.hidden?[aim.x,aim.y]:pos;
  const radarKeys=(radar.items??[]).map(radarKey);
  const radarStamp=JSON.stringify(radarKeys);
  const radarItems=radar.items?.filter(item=>radarNotice?.includes(radarKey(item)))??[];
  const showRadar=module==='overview'&&!blocked&&!open&&current.pageVisible&&radarItems.length>0&&!readyGuide;
  const radarBlockingItems=radarItems.filter(radarBlocking);
  const showRadarBlock=showRadar&&!radarExpanded&&radarBlockingItems.length>0&&!radarBlockDismissed;
  // R8-OBS-11: radar failures are signalled, not silent.
  const showRadarFailure=module==='overview'&&!blocked&&!open&&current.pageVisible&&radar.failed&&!radarFailureDismissed&&!readyGuide&&!showRadar;
  useEffect(()=>{if(!radar.failed)setRadarFailureDismissed(false);},[radar.failed]);
  const bubbleStyle=nudgePlacement(layout,viewportSize);
  // The radar is taller than a one-line reminder: place it with its real
  // height estimate so the whole panel, close button included, starts inside
  // the viewport instead of growing past it (reauditoria 17/12, N1).
  const radarStyle=nudgePlacement(layout,viewportSize,{width:272,height:320});
  useEffect(()=>{
    if(module!=='overview'||blocked||open||!current.pageVisible||readyGuide||radarStamp==='[]'||!radarGate)return;
    const settle=setTimeout(()=>{
      if(document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      const keys=JSON.parse(radarStamp);
      const fresh=radarArrival.current&&radarGate.offerAll?radarGate.offerAll(keys)
        :radarGate.offerNew?radarGate.offerNew(keys):(radarGate.offer(keys)?keys:null);
      if(fresh?.length){radarArrival.current=false;setRadarNotice(fresh);setRadarExpanded(false);setRadarBlockDismissed(false);}
    },850);
    return ()=>clearTimeout(settle);
  },[radarStamp,module,blocked,open,current.pageVisible,radarGate,readyGuide]);
  useEffect(()=>{
    // The 18 s auto-dismiss folds the open radar surface — expanded panel or
    // blocking announcement — back to its badge (H5): the badge itself is
    // compact, covers nothing and stays until the operator acts on it.
    if(!showRadar||(!radarExpanded&&!showRadarBlock))return;
    const timer=setTimeout(()=>{
      if(!advisoryRef.current?.contains(document.activeElement)){setRadarExpanded(false);setRadarBlockDismissed(true);}
    },18000);
    return ()=>clearTimeout(timer);
  },[showRadar,radarExpanded,showRadarBlock,radarNotice]);
  useEffect(()=>{
    if(module!=='overview'||blocked||open||!current.pageVisible)setRadarNotice(null);
    if((guide&&guide.context!==context)||blocked)endGuide();
  },[module,blocked,open,current.pageVisible,guide,context,endGuide]);
  function radarOpen(item){
    setRadarNotice(null);
    if(onOpenRadar?.(item)){
      setOpen(false);
      setRateGuide(item.code==='rate_expiring'?item:null);
    }
    else radar.reload();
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
  // Chat guides only; the tutorial aims its own beacon in aimTutorial and
  // never comes through here. An exact nav-* menu entry really opens that
  // module through the shell navigation (which owns the payment lock);
  // every other control is only highlighted, never clicked. A refused
  // navigation returns blocked without closing the chat or starting a
  // highlight, so the chat can explain the payment lock in one message.
  function showGuide(id,source){
    const navigation=attemptGuideNavigation(id,source,onNavigate);
    if(navigation.kind==='blocked')return navigation;
    launcher.current?.focus();
    if(navigation.kind==='navigated'){endGuide();setOpen(false);return navigation;}
    setGuide({id,context,source});setOpen(false);
    return navigation;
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
    const move=()=>{
      const next=windowViewport(), previous=lastViewport.current;
      lastViewport.current=next;
      setPos(p=>resizeLauncherPosition(p,previous,next,customPosition.current));
      setViewportSize({left:0,top:0,...next});
    };
    window.addEventListener('resize',move);
    return ()=>window.removeEventListener('resize',move);
  },[]);
  // R8-H03: blocked (modal) hides the mascot but keeps chat state/open intact.
  useEffect(()=>{
    if(!tutorial)return;
    const onKey=event=>{
      if(event.key!=='Escape'||event.defaultPrevented)return;
      // R8-OBS-10: a wizard/viewer/modal owns Escape while it is open; the
      // tutorial must not swallow it (no capture, no stopPropagation).
      if(blocked||document.querySelector('[aria-modal="true"]'))return;
      cancelTutorial('Tutorial encerrado.');
    };
    document.addEventListener('keydown',onKey);
    return ()=>document.removeEventListener('keydown',onKey);
  },[tutorial,blocked]);
  // R8-OBS-08: focus the tutorial panel when it opens (not on every step).
  useEffect(()=>{if(tutorial)tutorialPanel.current?.focus?.({preventScroll:true});},[Boolean(tutorial)]);
  // Support page Ajuda -> guided tutorial (R8-OBS-13).
  useEffect(()=>{
    const start=()=>{if(module==='support')startTutorial('support');};
    window.addEventListener('rma-support-tutorial',start);
    return ()=>window.removeEventListener('rma-support-tutorial',start);
  });
  useEffect(()=>{
    if(tutorial&&tutorial.module!==module)cancelTutorial('Tutorial encerrado por mudança de módulo.');
    // A modal (blocked) only hides/inerts the panel below; it does not cancel it.
  },[module,tutorial]);
  useEffect(()=>{
    if(!tutorialNotice)return;
    const timer=setTimeout(()=>setTutorialNotice(''),6000);
    return ()=>clearTimeout(timer);
  },[tutorialNotice]);
  // The tutorial reminder is local to this mascot and this session: one offer per module, never while
  // another notice is on screen, never over a modal, a payment lock or a hidden page, and never after
  // the operator already opened the tutorial here.
  useEffect(()=>{
    if(blocked||open||tutorial||!current.pageVisible||readyGuide||showRadar||nudge)return;
    if(!tutorialScripts[module]||tutorialSeen.current.has(module))return;
    // The gate is consumed only when the notice is really shown: an effect that re-runs before the
    // settle would otherwise spend the offer and cancel its own timer.
    const settle=setTimeout(()=>{
      if(document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      if(!tutorialGate.current.offer(module))return;
      setTutorialNudge(module);
    },1800);
    return ()=>clearTimeout(settle);
  },[blocked,open,tutorial,module,current.pageVisible,readyGuide,showRadar,nudge]);
  useEffect(()=>{setTutorialNudge(null);},[module]);
  // R8-H05: the invitation auto-closes and never lingers over actions.
  useEffect(()=>{
    if(!tutorialNudge)return;
    const timer=setTimeout(()=>{
      if(!advisoryRef.current?.contains(document.activeElement))setTutorialNudge(null);
    },12000);
    return ()=>clearTimeout(timer);
  },[tutorialNudge]);
  useEffect(()=>{if(blocked||open||tutorial)setTutorialNudge(null);},[blocked,open,tutorial]);
  useEffect(()=>{
    if(blocked||(!open))return;
    const onEscape=event=>{
      if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('[aria-modal="true"]'))return;
      setOpen(false);launcher.current?.focus();
    };
    document.addEventListener('keydown',onEscape);
    return ()=>document.removeEventListener('keydown',onEscape);
  },[blocked,open]);
  // Idle repertoire: one short maintenance act every 20-40 s of real idle
  // time. Acts never cut in or out: each one fades in from the neutral pose
  // (phase 'enter'), plays, then fades out ('exit') before the stage clears,
  // and any active state (drag, chat, tutorial, pointing, radar/popover,
  // modal, hover/focus, hidden page, reduced motion) sends a playing act
  // through that same exit instead of dropping it at once.
  const idleAllowed=canPlayIdle({blocked,open,tutorial:Boolean(tutorial),guiding:Boolean(readyGuide),
    radar:showRadar||showRadarFailure,nudge:Boolean(nudge||tutorialNudge),dragging,hovered,focused,
    hidden:Boolean(aim?.hidden),pageVisible:current.pageVisible,
    reducedMotion:typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches});
  const showIdle=next=>{idleShowRef.current=next;setIdleShow(next);};
  const beginIdleExit=()=>{
    const current=idleShowRef.current;
    if(!current||current.phase==='exit')return;
    showIdle({id:current.id,phase:'exit'});
    clearTimeout(idleExitTimer.current);
    idleExitTimer.current=setTimeout(()=>{
      idleExitTimer.current=null;showIdle(null);setIdleCycle(c=>c+1);
    },IDLE_EXIT_MS);
  };
  useEffect(()=>()=>clearTimeout(idleExitTimer.current),[]);
  useEffect(()=>{
    if(!idleAllowed){beginIdleExit();return;}
    if(idleShowRef.current)return; // an act is entering, playing or leaving; its timers drive it
    let cancelled=false;
    const timers=[];
    const wait=Number.isFinite(idleDelayMs)?idleDelayMs:nextIdleDelayMs(idleRandom);
    timers.push(setTimeout(()=>{
      if(cancelled)return;
      const act=pickIdleAct(idleRandom,lastIdleAct.current);
      lastIdleAct.current=act.id;
      showIdle({id:act.id,phase:'enter'});
      timers.push(setTimeout(()=>{if(!cancelled)showIdle({id:act.id,phase:'play'});},IDLE_ENTER_MS));
      timers.push(setTimeout(()=>{if(!cancelled)beginIdleExit();},IDLE_ENTER_MS+act.durationMs));
    },wait));
    return ()=>{cancelled=true;timers.forEach(clearTimeout);};
  },[idleAllowed,idleCycle,idleRandom,idleDelayMs]);
  function persist(value) {
    customPosition.current=true;
    setPos(value);
    try{localStorage.setItem('rma.support.position.'+userId,JSON.stringify(serializeLauncherPosition(value,windowViewport())));}catch{}
  }
  function down(event) {
    if(event.button!==0)return;
    ignoreClick.current=false;
    const rect=event.currentTarget.getBoundingClientRect();
    start.current={x:event.clientX,y:event.clientY,pos:[rect.left,rect.top],id:event.pointerId,moved:false};setDragging(true);
    setManualMotion(true);endGuide();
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
    if(finish){start.current=null;setDragging(false);}
  }
  function handleKey(event){
    const steps={ArrowUp:[0,-16],ArrowDown:[0,16],ArrowLeft:[-16,0],ArrowRight:[16,0]};
    if(event.target===launcher.current&&Object.hasOwn(steps,event.key)){
      event.preventDefault();const [x,y]=steps[event.key], rect=launcher.current.getBoundingClientRect();
      setManualMotion(true);endGuide();persist(bounded(rect.left+x,rect.top+y));
    }
  }
  // R8-H03/OBS-10: while a modal blocks, stay mounted (state preserved) but
  // hidden, inert and out of the tab order; the chat itself is not rendered.
  return <><aside className="rma-mascot" aria-label="Mascote da Central Noturna" aria-hidden={blocked||undefined} inert={blocked?true:undefined}
    style={{left:layout[0],top:layout[1],visibility:blocked?'hidden':undefined}} data-guide-travel={readyGuide&&!manualMotion?'true':undefined}
    data-manual-motion={manualMotion?'true':undefined} data-guide-no-room={aim?.hidden?'true':undefined} onKeyDown={handleKey}>
    <button data-support-explain={open?'mascot-chat-close':'mascot-chat-open'} type="button" ref={launcher} className="support-launcher"
      aria-label={(open?'Fechar ':'Abrir ')+mascotDisplayName(nickname)+'. Arraste ou use as setas do teclado para mover a mascote.'}
      title="Arraste ou use as setas do teclado para mover · clique com o botão direito para Suporte"
      tabIndex={blocked||aim?.hidden?-1:undefined} aria-hidden={aim?.hidden||undefined} aria-expanded={open}
      onPointerDown={down} onPointerMove={e=>at(e,false)} onPointerUp={e=>at(e,true)} onPointerCancel={()=>{start.current=null;ignoreClick.current=false;setDragging(false);}}
      onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
      onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
      onClick={()=>{if(ignoreClick.current){ignoreClick.current=false;return;}setManualMotion(true);endGuide();setOpen(v=>!v);}}
      onContextMenu={e=>{e.preventDefault();endGuide();if(onOpenSupport()===false){setChatProblem(paymentNavigationMessage);setOpen(true);return;}setOpen(false);}}>
      <MascotArt mode={aim?.direction?'pointing':showRadar||nudge?'notice':open?(chatGesture?.mode??'listening'):'idle'} direction={aim?.direction} dock={aim} gestureKey={chatGesture?.key} idleAct={idleShow?.id??null} idlePhase={idleShow?.phase??null}/>
    </button>
    {!blocked&&readyGuide&&<GuideBeacon key={readyGuide.id} request={readyGuide} module={module} onDock={aimGuide} onDone={endGuide} launcher={launcher} quiet={Boolean(tutorial)}/>}
    {showRadarBlock&&<section className="panel support-nudge support-radar-block" style={radarStyle} ref={advisoryRef} aria-label="Radar de pendências: bloqueio">
      <div className="support-nudge-head">
        <strong role="status">Radar de pendências · {radar.total}</strong>
        <button data-support-explain="mascot-notice-close" type="button" className="btn" onClick={()=>{setRadarBlockDismissed(true);launcher.current?.focus();}}>Fechar aviso</button>
      </div>
      <RadarItems items={radarBlockingItems} onOpen={radarOpen} clients={clients}/>
      <div className="support-actions">
        <button data-support-target="support-radar-open" type="button" className="btn" aria-label={`Radar de pendências: ${radar.total} ${radar.total===1?'pendência':'pendências'}. Abrir radar`} onClick={()=>setRadarExpanded(true)}>Abrir radar</button>
      </div>
    </section>}
    {showRadar&&!radarExpanded&&!showRadarBlock&&<button type="button" data-support-target="support-radar-open" className="panel support-nudge support-radar-badge" style={radarStyle} ref={advisoryRef} aria-label={`Radar de pendências: ${radar.total} ${radar.total===1?'pendência':'pendências'}. Abrir radar`} onClick={()=>setRadarExpanded(true)}>
      <strong role="status">Radar de pendências · {radar.total}</strong>
    </button>}
    {showRadar&&radarExpanded&&<section className="panel support-nudge" style={radarStyle} ref={advisoryRef} aria-label="Radar de pendências">
      <div className="support-nudge-head">
        <strong role="status">Radar de pendências</strong>
        <button data-support-explain="mascot-radar-close" type="button" className="btn" onClick={()=>{setRadarNotice(null);launcher.current?.focus();}}>Fechar radar</button>
      </div>
      <RadarItems items={radarItems} onOpen={radarOpen} clients={clients}/>
      {/* The radar lists the three most urgent pendencies by design; when
          more exist than the panel is showing, it says so instead of
          letting them read as resolved (post-#52, H2). */}
      {radar.total>radarItems.length&&<p className="support-radar-more">+{radar.total-radarItems.length} mais {radar.total-radarItems.length===1?'pendência':'pendências'}</p>}
    </section>}
    {showRadarFailure&&<section className="panel support-nudge" style={radarStyle} ref={advisoryRef} aria-label="Radar de pendências indisponível">
      <p className="inline-message inline-message--danger" role="alert">Não foi possível atualizar o radar de pendências agora. O restante do painel continua disponível.</p>
      <div className="support-actions">
        <button data-support-explain="mascot-radar-retry" type="button" className="btn" onClick={()=>radar.reload()}>Tentar novamente</button>
        <button data-support-explain="mascot-notice-close" type="button" className="btn" onClick={()=>setRadarFailureDismissed(true)}>Fechar aviso</button>
      </div>
    </section>}
    {nudge && <section className="panel support-nudge" style={bubbleStyle} ref={advisoryRef} aria-label="Lembrete da mascote">
      <p className="inline-message inline-message--info" role="status">{guidanceMessage(nudge.code)}</p>
      <div className="support-actions">
        {canOpenClosing(nudge.code)&&<button data-support-explain="mascot-radar-open-closing" className="btn" onClick={()=>{setAdvisory(null);onOpenClosing();}}>Abrir Fechamento</button>}
        <button data-support-explain="mascot-notice-close" className="btn" onClick={()=>{setAdvisory(null);launcher.current?.focus();}}>Fechar aviso</button>
      </div>
    </section>}
    {open && !blocked && <MascotChat scope={scope} issue={issue} onUnavailable={onUnavailable} anchor={pos} userId={userId} profileName={profileName} module={module}
      aiAvailable={aiAvailable} statusError={statusError}
      draft={chatDraft} setDraft={setChatDraft} turns={chatTurns} setTurns={setChatTurns}
      problem={chatProblem} setProblem={setChatProblem}
      thread={chatThread} speech={chatSpeech} lastControl={chatLastControl}
      onGuide={showGuide} navigationBlocked={navigationBlocked} onGesture={setChatGesture} onTutorial={()=>startTutorial(module)} onClose={()=>{setOpen(false);launcher.current?.focus();}}/>}
  </aside>
  {tutorial&&<section className="panel support-tutorial" role="region" aria-label="Tutorial guiado" ref={tutorialPanel} tabIndex={-1}
    aria-hidden={blocked||undefined} inert={blocked?true:undefined}
    style={{...(tutorialPos?{left:tutorialPos.x,top:tutorialPos.y,bottom:'auto'}:{}),visibility:blocked?'hidden':undefined}}>
    <div className="support-tutorial-head" onPointerDown={startTutorialDrag}>
      <span className="support-tutorial-grip" aria-hidden="true"><svg viewBox="0 0 12 18" width="10" height="14" fill="currentColor"><circle cx="3" cy="3" r="1.3"/><circle cx="9" cy="3" r="1.3"/><circle cx="3" cy="9" r="1.3"/><circle cx="9" cy="9" r="1.3"/><circle cx="3" cy="15" r="1.3"/><circle cx="9" cy="15" r="1.3"/></svg></span>
      <p className="support-tutorial-step">Passo {tutorial.index+1} de {tutorial.steps.length}</p>
    </div>
    <div aria-live="polite" aria-atomic="true">
      <h3>{tutorialStep?.title}</h3>
      <p>{tutorialStep?.body}</p>
    </div>
    {tutorialStep?.target&&!tutorialPointing&&<p className="inline-message inline-message--info" role="status">Procurando este controle na tela… se ele não aparecer nesta vista, siga o passo para encontrá-lo.</p>}
    {!tutorialStep?.target&&<p className="inline-message inline-message--info" role="status">Este ponto é explicado sem destaque: ele não é um controle da tela.</p>}
    <div className="support-actions">
      <button data-support-explain="tutorial-prev" type="button" className="btn" disabled={tutorial.index===0} onClick={()=>moveTutorial(-1)}>Anterior</button>
      {tutorial.index+1<tutorial.steps.length
        ? <button data-support-explain="tutorial-next" type="button" className="btn btn-primary" onClick={()=>moveTutorial(1)}>Seguinte</button>
        : <button data-support-explain="tutorial-next" type="button" className="btn btn-primary" onClick={()=>cancelTutorial('Tutorial concluído.')}>Concluir tutorial</button>}
      <button data-support-explain="tutorial-exit" type="button" className="btn" onClick={()=>cancelTutorial('Tutorial encerrado.')}>Sair do tutorial</button>
    </div>
  </section>}
  {!blocked&&tutorialNudge&&!tutorial&&!showRadar&&!nudge&&!readyGuide&&<section className="panel support-nudge support-nudge--tutorial" style={bubbleStyle} ref={advisoryRef} aria-label="Tutorial da mascote">
    <p className="inline-message inline-message--info" role="status"><strong>Tutorial</strong>{' — Posso te mostrar como usar esta tela? Escreva /tuto ou toque em Ver tutorial.'}</p>
    <div className="support-actions">
      <button data-support-explain="mascot-tutorial-open" type="button" className="btn" onClick={()=>{if(!startTutorial(module))setTutorialNudge(null);}}>Ver tutorial</button>
      <button data-support-explain="mascot-tutorial-dismiss" type="button" className="btn" onClick={()=>{tutorialGate.current.dismiss();setTutorialNudge(null);launcher.current?.focus();}}>Agora não</button>
    </div>
  </section>}
  {!blocked&&tutorialNotice&&<p className="support-tutorial-notice" role="status">{tutorialNotice}</p>}
  </>;
}
function visibleViewport() {
  const v=window.visualViewport;
  return v ? {left:v.offsetLeft,top:v.offsetTop,width:v.width,height:v.height}
    : {left:0,top:0,width:window.innerWidth,height:window.innerHeight};
}

const BAND_LABELS = ['Normal', 'Extra', 'Especial'];
const dateBRSupport = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');

/** The components of one visit's frozen calculation, read the way the panel already reads them.
 *  Exported so the rendering is testable without mounting the whole chat (R8-I5). */
export function VisitBreakdown({ breakdown }) {
  if (!breakdown) return null;
  const keys = ['normal', 'extra', 'special'];
  return <div className="support-breakdown">
    {BAND_LABELS.map((label, index) => <p key={label}>{label}: {breakdown.minutes[keys[index]]} min — {breakdown.rates[keys[index]] == null ? 'sem tarifa na vigência' : `${brl(breakdown.rates[keys[index]])}/h`}</p>)}
    <p>Valor da visita: {brl(breakdown.amountCents)} · trabalhados: {breakdown.workedMinutes} min · total: {breakdown.minutes.total} min.</p>
    <p>Vigência aplicada desde {dateBRSupport(breakdown.effectiveFrom)} · incluída no abono: {breakdown.included ? 'sim' : 'não'} · feriado: {breakdown.holiday ? 'sim' : 'não'}.</p>
    {breakdown.parts.length > 0 && <p>Peças: {breakdown.parts.map(part => `${part.name} ${brl(part.costCents)}`).join(' · ')} (total {brl(breakdown.partsCents)}).</p>}
  </div>;
}

const chatTime = value => new Date(value).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
// Simulated typing is a courtesy, not a delay: only long catalogued answers earn it, and it is
// skipped entirely when the operator asked for reduced motion.
const chatTypingDelay = text => (typeof text==='string'&&text.length>80)?Math.min(800,300+text.length*4):0;
const chatReducedMotion = () => typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function MascotAvatar(){return <span className="support-message-avatar" aria-hidden="true"><svg viewBox="0 0 18 18" width="12" height="12" fill="none"><circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.5"/><path d="M9 2.2v2.2M9 13.6v2.2M2.2 9h2.2M13.6 9h2.2M4.2 4.2l1.6 1.6M12.2 12.2l1.6 1.6M13.8 4.2l-1.6 1.6M5.8 12.2l-1.6 1.6" stroke="currentColor" strokeWidth="1.4"/></svg></span>;}
function MascotChat({userId,profileName,module,scope,issue,onUnavailable,anchor,onClose,onGuide,navigationBlocked,onGesture,onTutorial,aiAvailable,statusError,draft,setDraft,turns,setTurns,problem,setProblem,thread,speech,lastControl}) {
  const [busy,setBusy]=useState(false), [typing,setTyping]=useState(false);
  const [commandMenu,setCommandMenu]=useState(false);
  const freeMode=Boolean(parseAskCommand(draft));
  const aiOff=aiAvailable===false;
  const mode=busy?'thinking':problem?'error':turns.at(-1)?.reason==='clarify'?'notice':turns.length?'answer':'listening';
  const gestureKey=turns.at(-1)?.serial;
  useEffect(()=>{
    onGesture({mode,key:gestureKey});
    return ()=>onGesture(null);
  },[mode,gestureKey,onGesture]);
  const [viewport,setViewport]=useState(visibleViewport);
  const transcript=useRef(null), submitting=useRef(false), pendingFetch=useRef(null);
  const close=useRef(null), alive=useRef(true), questionInput=useRef(null);
  const commandButton=useRef(null), commandMenuRef=useRef(null), waitToken=useRef(0), waitTimer=useRef(null);
  const nickname=readMascotName(browserMascotStorage(),userId);
  const {direction,...position}=chatPlacement(anchor,viewport);
  useEffect(()=>{
    alive.current=true;
    // R8-OBS-09: focus the question field on open, not "Fechar".
    questionInput.current?.focus();
    // R8-H03: closing/reopening (or a guide/modal) must not destroy the server
    // thread either; it lives in the parent and expires by its own TTL.
    return ()=>{alive.current=false;};
  },[]);
  useEffect(()=>{if(commandMenu)commandMenuRef.current?.querySelector('[role="menuitem"]')?.focus();},[commandMenu]);
  // R8-OBS-11: bounded, cancellable wait. The API wrapper has no AbortSignal,
  // so cancelling/timeout abandons the wait and ignores the late answer; the
  // timeout handle is cleared on settlement and on cancel so it cannot fire later.
  function clearWaitTimer(){
    if(waitTimer.current!=null){clearTimeout(waitTimer.current);waitTimer.current=null;}
  }
  function boundedWait(request){
    const token=++waitToken.current;
    clearWaitTimer();
    return new Promise((resolve,reject)=>{
      let settled=false;
      const timer=setTimeout(()=>{
        if(settled)return;
        settled=true;
        if(waitTimer.current===timer)waitTimer.current=null;
        reject(Object.assign(new Error('support_wait_timeout'),{waitTimeout:true,token}));
      },20000);
      waitTimer.current=timer;
      const finish=(callback,value)=>{
        if(settled)return;
        settled=true;
        if(waitTimer.current===timer)clearWaitTimer();
        callback(value);
      };
      Promise.resolve(request).then(value=>finish(resolve,{value,token}),error=>finish(reject,error));
    });
  }
  function cancelWait(){
    clearWaitTimer();
    waitToken.current++;
    submitting.current=false;setBusy(false);setTyping(false);
    setProblem('Espera cancelada. Sua pergunta continua no campo; envie de novo quando quiser.');
    questionInput.current?.focus();
  }
  useEffect(()=>{
    const v=window.visualViewport;
    const update=()=>setViewport(visibleViewport());
    window.addEventListener('resize',update);
    v?.addEventListener('resize',update);
    v?.addEventListener('scroll',update);
    return ()=>{window.removeEventListener('resize',update);v?.removeEventListener('resize',update);v?.removeEventListener('scroll',update);};
  },[]);
  useEffect(()=>{if(transcript.current)transcript.current.scrollTop=transcript.current.scrollHeight;},[turns]);
  function runTutorial(){
    setDraft('');setProblem('');
    if(onTutorial?.())return true;
    const serial=++speech.current;
    setTurns(previous=>[...previous.slice(-5),{source:'local',serial,question:'/tuto',at:Date.now(),answer:'Este módulo ainda não tem tutorial. Estou preparando os próximos.'}]);
    return false;
  }
  // A refused module navigation (payment lock) keeps this chat open and
  // shows the shell's one clear message; nothing else is added.
  function guideOrProblem(id,source){
    const outcome=onGuide(id,source);
    if(outcome?.kind==='blocked')setProblem(outcome.message);
    return outcome;
  }
  async function askModel(question){
    if(!question){setProblem('Escreva a pergunta depois de /livre. Exemplo: /livre Tenho algo pendente?');return;}
    if(aiOff){setProblem('O modo livre precisa do DeepSeek configurado e ativado em Suporte. O guia local e o tutorial continuam disponíveis sem IA.');return;}
    submitting.current=true;setBusy(true);setProblem('');
    const token=waitToken.current+1;
    try{
      const {clientId,contractId,month,entryId}=scope??{};
      const cleanScope=clientId&&contractId&&month?{clientId,contractId,month,...(entryId?{entryId}:{})}:null;
      const {value:response}=await boundedWait(api.supportAsk({module,text:question,...(cleanScope?{scope:cleanScope}:{})}));
      if(waitToken.current!==token)return; // cancelled while waiting
      setDraft('');
      const serial=++speech.current;
      const delay=alive.current&&!chatReducedMotion()?chatTypingDelay(response.answer):0;
      if(delay){setTyping(true);await new Promise(resolve=>setTimeout(resolve,delay));if(alive.current)setTyping(false);}
      setTurns(previous=>[...previous.slice(-5),{source:['model','provider'].includes(response.source)?'model':'local',serial,question:`/livre ${question}`,at:Date.now(),answer:response.answer,composed:response.composed===true,privacy:['model','provider'].includes(response.source)&&response.composed!==true}]);
    }catch(e){
      if(waitToken.current!==token)return;
      // R8-OBS-11: one visible error, not a banner plus a duplicate turn.
      setProblem(e?.waitTimeout?'A resposta demorou demais e a espera foi encerrada. Sua pergunta continua no campo; tente de novo.':messageFor(e));
      if(e?.payload?.error==='support_unavailable')void onUnavailable();
    }finally{
      if(waitToken.current===token){clearWaitTimer();submitting.current=false;if(alive.current){setTyping(false);setBusy(false);}}
    }
  }
  async function sendQuestion(event){
    event.preventDefault();
    const text=draft.trim();
    if(!text||submitting.current)return;
    if(parseTutorialCommand(text)){runTutorial();return;}
    // Safe local command, no AI (auditoria final 17/12): «/mostrar
    // lançamentos» and the command-menu entry open the module through the
    // shell, which owns the payment lock.
    if(/^\/(?:mostrar|abrir|ir(?:\s+para)?)\s+lan[cç]amentos$/i.test(text)||/^\/lan[cç]amentos$/i.test(text)){
      if(guideOrProblem('nav-entries','local')?.kind!=='blocked'){setDraft('');setProblem('');}
      return;
    }
    const ask=parseAskCommand(text);
    if(ask){await askModel(ask.question);return;}
    const root=document.querySelector('main[data-support-screen]');
    const inspect=id=>inspectGuideTarget(root,module,id);
    const matched=interpretControlQuestion(text,module,lastControl.current);
    if(matched){
      const answer=controlReply(matched,module,inspect,{navigationBlocked});
      lastControl.current=answer.control??null;
      if(answer.guide){
        if(guideOrProblem(answer.guide,'local')?.kind!=='blocked'){setDraft('');setProblem('');}
        return;
      }
      setDraft('');setProblem('');
      const serial=++speech.current;
      setTurns(previous=>[...previous.slice(-5),{...answer,source:'local',serial,question:text,at:Date.now()}]);
      return;
    }
    lastControl.current=null;
    // R8-H02: without AI, answer from the local guide instead of a dead end.
    if(aiOff){
      const serial=++speech.current;
      setDraft('');setProblem('');
      setTurns(previous=>[...previous.slice(-5),{source:'local',serial,question:text,at:Date.now(),
        answer:'Não encontrei isso no guia local desta tela. Pergunte onde fica um controle pelo nome, escreva /tuto para o tutorial guiado, ou configure o DeepSeek em Suporte para o modo livre.'}]);
      return;
    }
    submitting.current=true;setBusy(true);setProblem('');
    const token=waitToken.current+1;
    try{
      thread.current??=crypto.randomUUID();
      const {clientId,contractId,month,entryId}=scope??{};
      const cleanScope=clientId&&contractId&&month?{clientId,contractId,month,...(entryId?{entryId}:{})}:null;
      const request=api.supportConversation({module,thread:thread.current,text,...(cleanScope?{scope:cleanScope}:{})});
      pendingFetch.current=request;
      const {value:response}=await boundedWait(request);
      if(waitToken.current!==token)return; // cancelled while waiting
      if(response.guide&&guideOptions(module).some(option=>option.id===response.guide)){
        if(guideOrProblem(response.guide,response.source)?.kind!=='blocked')setDraft('');
        return;
      }
      setDraft('');
      const detail=response.diagnostic&&response.diagnostic===issue?.kind?issueMessage(issue.code):null;
      const next=Object.hasOwn(operationalControl,response.operation)?operationalControl[response.operation]:null;
      const control=next&&guideEntry(module,next)&&inspect(next).status==='ready'?next:null;
      lastControl.current=control;
      const serial=++speech.current;
      const turn={...response,detail,control,serial,question:response.protected?'Pergunta omitida por privacidade.':(response.questionLabel||text),at:Date.now()};
      const delay=alive.current&&!chatReducedMotion()?chatTypingDelay(response.answer):0;
      if(delay){setTyping(true);await new Promise(resolve=>setTimeout(resolve,delay));if(alive.current)setTyping(false);}
      setTurns(previous=>[...previous.slice(-5),turn]);
    }catch(e){
      if(waitToken.current!==token)return;
      if(e?.payload?.error==='support_unavailable'){
        // Local fallback turn is the single visible explanation (no duplicate banner).
        const serial=++speech.current;
        setTurns(previous=>[...previous.slice(-5),{source:'local',serial,question:text,at:Date.now(),
          answer:'A IA está indisponível agora, mas o guia local continua: pergunte onde fica um controle pelo nome ou escreva /tuto para o tutorial.'}]);
        setDraft('');
        void onUnavailable();
      } else {
        setProblem(e?.waitTimeout?'A resposta demorou demais e a espera foi encerrada. Sua pergunta continua no campo; tente de novo.':messageFor(e));
      }
    }
    finally{pendingFetch.current=null;if(waitToken.current===token){clearWaitTimer();submitting.current=false;if(alive.current){setTyping(false);setBusy(false);}}}
  }
  function commandMenuKey(event){
    const items=[...(commandMenuRef.current?.querySelectorAll('[role="menuitem"]')??[])];
    const index=items.indexOf(document.activeElement);
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setCommandMenu(false);commandButton.current?.focus();}
    else if(event.key==='ArrowDown'){event.preventDefault();items[(index+1)%items.length]?.focus();}
    else if(event.key==='ArrowUp'){event.preventDefault();items[(index-1+items.length)%items.length]?.focus();}
    else if(event.key==='Home'){event.preventDefault();items[0]?.focus();}
    else if(event.key==='End'){event.preventDefault();items.at(-1)?.focus();}
    else if(event.key==='Tab'){setCommandMenu(false);}
  }
  return <section className="panel support-flyout" data-direction={direction} style={position} aria-labelledby="support-chat-title">
    <div className="support-chat-head"><MascotArt mode={mode} gestureKey={gestureKey}/><h2 id="support-chat-title">Conversa com {mascotDisplayName(nickname)}</h2><button data-support-explain="mascot-chat-close" ref={close} className="btn" onClick={onClose}>Fechar</button></div>
    <p className="support-greeting">{mascotGreeting(profileName,nickname)}</p>
    {statusError&&<p className="support-problem" role="status">Não foi possível verificar o DeepSeek. O guia local e o tutorial continuam disponíveis.</p>}
    {!statusError&&aiOff&&<p className="support-problem" role="status">IA não configurada ou desativada: guia local e tutorial disponíveis; o modo livre precisa do DeepSeek em Suporte.</p>}
    {turns.length>0&&<div className="support-transcript" ref={transcript} role="log" aria-label="Respostas da mascote" tabIndex={0}>
      {turns.map((turn,index)=><div className="support-message-group" key={index}>
        <div className="support-message support-message--user">
          <p>{turn.question}</p>
          <time dateTime={new Date(turn.at).toISOString()}>{chatTime(turn.at)}</time>
        </div>
        <div className="support-message support-message--mascot">
          <MascotAvatar/>
          <div className="support-message-body">
          {conversationOrigin(turn.source)&&<small className="support-origin">Fonte: {conversationOrigin(turn.source)}</small>}
          {turn.privacy&&<small className="support-privacy">Resposta gerada pelo DeepSeek com fatos do sistema.</small>}
          {turn.composed&&<small className="support-privacy">Classificação pelo DeepSeek · resposta redigida pelo sistema.</small>}
          <p>{guidanceMessage(turn.operation)??turn.answer}</p>
          {turn.breakdown&&<VisitBreakdown breakdown={turn.breakdown} />}
          {turn.detail&&<p><small className="support-origin">Guia local: </small>{turn.detail}</p>}
          {turn.reason==='provider'&&<small>Não foi possível usar a resposta do DeepSeek nesta pergunta.</small>}
          {turn.control&&<button data-support-explain="mascot-show-control" type="button" className="btn text-xs"
            onClick={()=>{
              // A menu entry opens through the shell, not its DOM node. The
              // lock may have engaged after this button was offered, so name
              // the payment instead of a generic unavailable control, and
              // keep the chat open.
              if(navigationModule(turn.control)){
                if(navigationBlocked)setProblem(paymentNavigationMessage);
                else guideOrProblem(turn.control,'local');
                return;
              }
              if(inspectGuideTarget(document.querySelector('main[data-support-screen]'),module,turn.control).status==='ready')guideOrProblem(turn.control,'local');
              else setProblem('Esse controle não está disponível nesta vista agora. Confira a seleção e o estado do registro.');
            }}>Mostrar {guideEntry(module,turn.control)?.label}</button>}
          {!turn.control&&turn.offerGuide&&<small>Se quiser, pergunte «Onde fica?».</small>}
          <time dateTime={new Date(turn.at).toISOString()}>{chatTime(turn.at)}</time>
          </div>
        </div>
      </div>)}
      {typing&&<div className="support-message support-message--mascot" data-typing="true" role="status" aria-label="A mascote está escrevendo">
        <MascotAvatar/>
        <span className="support-typing" aria-hidden="true"><span/><span/><span/></span>
      </div>}
    </div>}
    <form className="support-form support-conversation" onSubmit={sendQuestion}>
      <label className="support-sr-only" htmlFor="support-question-input">Sua pergunta</label>
      {commandMenu&&<div className="support-command-menu" role="menu" aria-label="Comandos da mascote" ref={commandMenuRef} onKeyDown={commandMenuKey}>
        <button type="button" role="menuitem" data-support-target="support-command-tutorial" onClick={()=>{setCommandMenu(false);runTutorial();}}>Tutorial do módulo</button>
        <button type="button" role="menuitem" data-support-target="support-command-entries" onClick={()=>{setCommandMenu(false);if(guideOrProblem('nav-entries','local')?.kind!=='blocked'){setDraft('');setProblem('');}}}>Mostrar Lançamentos</button>
        <button type="button" role="menuitem" data-support-target="support-command-free" onClick={()=>{setCommandMenu(false);setDraft(previous=>/^\/livre\s/.test(previous)?previous:previous.trim()?`/livre ${previous.trim()}`:'/livre ');setTimeout(()=>questionInput.current?.focus(),0);}}>Modo livre (IA)</button>
      </div>}
      <div className="support-composer">
        <div className="support-command-wrap">
          <button data-support-explain="mascot-command" type="button" ref={commandButton} className="support-command" aria-label="Comandos da mascote" title="Comandos da mascote" aria-haspopup="menu" aria-expanded={commandMenu}
            onClick={()=>setCommandMenu(open=>!open)}
            onKeyDown={event=>{if(event.key==='Escape'&&commandMenu){event.preventDefault();event.stopPropagation();setCommandMenu(false);}}}>
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true"><path d="M12.5 3.5l-5 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
          </button>
        </div>
        <textarea id="support-question-input" ref={questionInput} rows={1} maxLength={600} value={draft} onChange={event=>setDraft(event.target.value)} readOnly={busy} placeholder="Pergunte sobre esta tela…"
          onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent?.isComposing){event.preventDefault();event.currentTarget.form?.requestSubmit();}}}/>
        <button data-support-explain="mascot-chat-send" type="submit" className="support-send" aria-label="Enviar pergunta" disabled={busy||!draft.trim()}>
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true"><path d="M3 10h12M11 5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      </div>
    </form>
    {freeMode&&<p className="support-privacy-note" role="note">{aiOff?'Modo livre indisponível sem DeepSeek configurado e ativado. Sem o /livre, o guia local responde.':'Modo livre: o DeepSeek recebe apenas a intenção e os fatos do sistema; sua pergunta não é enviada.'}</p>}
    {busy&&<p className="support-status" role="status">Preparando orientação… <button data-support-explain="mascot-wait-cancel" type="button" className="btn" onClick={cancelWait}>Cancelar espera</button></p>}
    {problem&&<p className="support-problem" role="alert">{problem}</p>}
  </section>;
}

function MascotPreferences({userId,aiAvailable,visible,onToggle,configured,loading,unavailable}) {
  const [nickname,setNickname]=useState(()=>readMascotName(browserMascotStorage(),userId));
  const [nameDraft,setNameDraft]=useState(nickname), [nameError,setNameError]=useState('');
  // R8-OBS-12: peek only; visiting Suporte does not consume the invitation.
  const [invitation,setInvitation]=useState(()=>namingInviteDue(browserMascotStorage(),userId));
  function saveName(event){
    event.preventDefault();
    // R8-OBS-12: an empty name erases it, back to plain "a mascote".
    if(!nameDraft.trim()){clearName();return;}
    const value=normalizeMascotName(nameDraft);
    if(!value){setNameError('Escolha um nome de 2 a 32 caracteres, sem símbolos especiais.');return;}
    if(!saveMascotName(browserMascotStorage(),userId,value)){
      setNameError('Não consegui guardar o nome neste navegador. Você pode tentar de novo.');return;
    }
    claimNamingInvite(browserMascotStorage(),userId);
    setNickname(value);setNameDraft(value);setNameError('');setInvitation(false);
  }
  function clearName(){
    if(!clearMascotName(browserMascotStorage(),userId)){
      setNameError('Não consegui apagar o nome neste navegador. Você pode tentar de novo.');return;
    }
    setNickname('');setNameDraft('');setNameError('');
  }
  return <section className="panel support-card support-card-mascot" aria-labelledby="mascot-preferences">
    <h2 id="mascot-preferences">Mascote</h2>
    {/* R8-H02: local help works without AI; only free mode needs DeepSeek. */}
    <p>{aiAvailable?'Converse em português sobre a tela em que você está.':
      loading?'A mascote e o guia local estão disponíveis. Verificando o DeepSeek para o modo livre…':
      unavailable?'A mascote e o guia local estão disponíveis. Não foi possível verificar o DeepSeek para o modo livre.':
      configured?'A mascote e o guia local estão disponíveis. Ative a IA em Configurar DeepSeek para o modo livre.':
        'A mascote e o guia local estão disponíveis. Configure o DeepSeek apenas se quiser o modo livre com IA.'}</p>
    <p>Nome atual: <strong>{mascotDisplayName(nickname)}</strong></p>
    <fieldset>
      <label className="support-mascot-toggle">
        <input type="checkbox" role="switch" checked={visible} onChange={event=>onToggle(event.target.checked)} />
        {' Ativar mascote'}
      </label>
      <form className="support-form" onSubmit={saveName}>
        {invitation&&!nickname&&<p>Quando quiser, você pode me dar um nome. <button data-support-explain="mascot-naming-dismiss" type="button" className="btn" onClick={()=>{claimNamingInvite(browserMascotStorage(),userId);setInvitation(false);}}>Agora não</button></p>}
        <label>Nome da mascote<input value={nameDraft} onChange={event=>{setNameDraft(event.target.value);setNameError('');}}
          maxLength={32} autoComplete="off" aria-invalid={Boolean(nameError)} placeholder="a mascote" /></label>
        <div className="support-actions">
          <button data-support-target="support-name" type="submit" className="btn" disabled={nameDraft===nickname} aria-describedby={nameDraft===nickname?'support-name-reason':undefined}>Salvar nome</button>
          {nameDraft===nickname&&<span id="support-name-reason" className="text-xs text-muted">{nickname?'Altere o nome da mascote para salvar.':'Escreva um nome para a mascote para salvar.'}</span>}
          {nickname&&<button data-support-explain="support-name-clear" type="button" className="btn btn-danger" onClick={clearName}>Apagar nome</button>}
        </div>
        {nameError&&<p className="inline-message inline-message--danger" role="alert">{nameError}</p>}
      </form>
    </fieldset>
  </section>;
}
