import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { diagnosticReport, guideOptions, issueMessage, radarKey, radarLabel, resolveGuideTarget } from './support-assistance.mjs';

export function useRadar(revision,paused,module){
  const [result,setResult]=useState(null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(paused)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy||document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      busy=true;
      try{
        const data=await api.supportRadar();
        if(active){setResult(data.items.filter(item=>radarLabel(item.code)));setFailed(false);}
      }catch{if(active){setResult(null);setFailed(true);}}
      finally{busy=false;}
    };
    const start=setTimeout(load,300),repeat=setInterval(load,60000);
    return ()=>{active=false;clearTimeout(start);clearInterval(repeat);};
  },[revision,paused,retry,module]);
  return {items:result,failed,reload:()=>setRetry(value=>value+1)};
}

export function RadarItems({items,onOpen}){
  return <ul className="support-radar-items">{items.map(item=><li key={radarKey(item)}>
    <button type="button" className="btn" onClick={()=>onOpen(item)}>
      {radarLabel(item.code)} <small>· {item.until?item.until.split('-').reverse().join('/'):item.month.split('-').reverse().join('/')}</small>
    </button>
  </li>)}</ul>;
}

export function GuideBeacon({request,module,onDone,onPoint,launcher}){
  const [marked,setMarked]=useState(false);
  const option=guideOptions(module).find(g=>g.id===request.id);
  useEffect(()=>{
    if(!option)return;
    const root=document.querySelector('main[data-support-screen]');
    let target, timer, frame, expires, waitTimer;
    const deadline=Date.now()+1600;
    // Validate before and after bringing this exact control into view. Never substitute a
    // nearby button or allow the language model to supply a selector.
    function clear(){
      target?.removeAttribute('data-support-marked');
      onPoint(false);cancelAnimationFrame(frame);clearInterval(timer);clearTimeout(expires);clearTimeout(waitTimer);
      document.removeEventListener('visibilitychange',cancel);
      document.removeEventListener('keydown',escape);
    }
    function cancel(){clear();onDone();}
    function escape(event){if(event.key==='Escape')cancel();}
    const valid=()=>document.visibilityState!=='hidden'&&!document.querySelector('[aria-modal="true"]')&&
      resolveGuideTarget(root,module,request.id,true)===target;
    const point=()=>{
      const anchor=launcher.current?.getBoundingClientRect(),rect=target.getBoundingClientRect();
      if(anchor)onPoint((rect.left+rect.right)<(anchor.left+anchor.right)?'left':'right');
    };
    function locate(){
      target=resolveGuideTarget(root,module,request.id);
      if(!target&&request.wait&&Date.now()<deadline){waitTimer=setTimeout(locate,100);return;}
      if(target){
        target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
        frame=requestAnimationFrame(()=>{
          if(!valid()){expires=setTimeout(cancel,6000);return;}
          target.setAttribute('data-support-marked','true');
          setMarked(true);point();
          timer=setInterval(()=>{if(!valid())cancel();else point();},120);
          expires=setTimeout(cancel,8000);
        });
      }else expires=setTimeout(cancel,6000);
    }
    locate();
    document.addEventListener('keydown',escape);
    document.addEventListener('visibilitychange',cancel);
    return clear;
  },[request,module,onDone,onPoint,launcher,option]);
  if(!option)return null;
  return <p className="support-guide-status" role="status">{marked?
    <>Opção destacada: <strong>{option.label}</strong>. {option.tip}</>:
    <>Se <strong>{option.label}</strong> não estiver visível e disponível nesta tela, não será destacada. {option.tip}</>}</p>;
}

export function SupportDiagnosis({issue}){
  const [copy,setCopy]=useState('');
  const report=diagnosticReport(issue), field=useRef(null);
  async function copyReport(){
    try{await navigator.clipboard.writeText(report);setCopy('Resumo copiado. Nenhum dado foi enviado.');}
    catch{field.current?.focus();field.current?.select();setCopy('O navegador não permitiu copiar. O texto está selecionado para cópia manual.');}
  }
  return <div className="support-answer">
    {report?<>
      <p>{issueMessage(issue.code)}</p>
      <label>Resumo para revisar antes de compartilhar<textarea className="field support-report" ref={field} value={report} readOnly rows={5}/></label>
      <button type="button" className="btn" onClick={copyReport}>Copiar resumo</button>
      {copy&&<p role="status">{copy}</p>}
    </>:<p>Nenhuma falha recente de PDF ou foto foi detectada neste contexto. Repita a ação que falhou e volte aqui se precisar de ajuda. Para fotos, use JPEG ou PNG de até 10 MB.</p>}
  </div>;
}
