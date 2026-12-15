import { conversationOrigin } from './support-chat-origin.mjs';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { guideDock, guideTip } from './support-guide-dock.mjs';
import { GUIDE_APPEAR_WINDOW_MS, guideOptions, modalOpen, radarKey, radarLabel, resolveGuideTarget } from './support-assistance.mjs';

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
    <button data-support-explain="mascot-radar-link" type="button" className="btn" onClick={()=>onOpen(item)}>
      {radarLabel(item.code)} <small>· {item.until?item.until.split('-').reverse().join('/'):item.month.split('-').reverse().join('/')}</small>
    </button>
  </li>)}</ul>;
}

export function GuideBeacon({request,module,onDone,onDock,launcher,quiet=false}){
  const [marked,setMarked]=useState(false);
  const option=guideOptions(module).find(g=>g.id===request.id);
  useEffect(()=>{
    if(!option)return;
    const root=document.querySelector('main[data-support-screen]');
    const anchor=launcher.current, mascot=anchor?.closest('.rma-mascot');
    const home=anchor?.getBoundingClientRect();
    let target, timer, frame, expires, waitTimer, stopped=false;
    const deadline=Date.now()+GUIDE_APPEAR_WINDOW_MS;
    const viewport=()=> {
      const v=window.visualViewport;
      return v?{left:v.offsetLeft,top:v.offsetTop,width:v.width,height:v.height}
        :{left:0,top:0,width:document.documentElement.clientWidth,height:document.documentElement.clientHeight};
    };
    // The only accepted destination is an exact, visible registered control; the mascot
    // itself can transiently cross it, but never ignore a modal or any other obstruction.
    const blocked=()=>document.visibilityState==='hidden'||modalOpen(document);
    const valid=()=>{
      if(!target||blocked()||resolveGuideTarget(root,module,request.id,true,mascot)!==target)return false;
      const box=target.getBoundingClientRect(), v=viewport();
      const x=(box.left+box.right)/2,y=(box.top+box.bottom)/2;
      return x>=v.left&&x<v.left+v.width&&y>=v.top&&y<v.top+v.height;
    };
    function clear(){
      stopped=true;
      target?.removeAttribute('data-support-marked');
      onDock(null);cancelAnimationFrame(frame);clearInterval(timer);clearTimeout(expires);clearTimeout(waitTimer);
      document.removeEventListener('visibilitychange',cancel);
      document.removeEventListener('keydown',escape);
      window.removeEventListener('wheel',cancel);
      window.removeEventListener('touchstart',cancel);
    }
    function cancel(){if(stopped)return;clear();onDone();}
    // R8-OBS-10: a modal/wizard/viewer owns Escape while open.
    function escape(event){if(event.key==='Escape'&&!modalOpen(document))cancel();}
    function dock(){
      if(!home)return;
      const rect=target.getBoundingClientRect(), v=viewport(), position=guideDock(rect,home,v);
      const tip=position?guideTip(rect,position,v):null;
      onDock(tip?{...position,...tip,width:home.width,height:home.height}:{hidden:true});
    }
    function mark(){
      target.setAttribute('data-support-marked','true');
      setMarked(true);dock();
      timer=setInterval(()=>{if(!valid())cancel();else dock();},120);
      expires=setTimeout(cancel,8000);
    }
    function locate(){
      if(blocked()){cancel();return;}
      target=resolveGuideTarget(root,module,request.id);
      if(!target&&request.wait&&Date.now()<deadline){waitTimer=setTimeout(locate,100);return;}
      if(!target){expires=setTimeout(cancel,6000);return;}
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const v=viewport(), rect=target.getBoundingClientRect();
      if(valid()&&rect.top>=v.top+10&&rect.bottom<=v.top+v.height-10){mark();return;}
      target.scrollIntoView({block:'center',inline:'nearest',behavior:reduced?'instant':'smooth'});
      let previous=null, stableSince=performance.now();
      const until=stableSince+1400;
      function settled(now){
        if(stopped)return;
        if(blocked()||resolveGuideTarget(root,module,request.id)!==target){cancel();return;}
        const box=target.getBoundingClientRect();
        if(!previous||Math.abs(previous.top-box.top)>.5||Math.abs(previous.left-box.left)>.5){
          previous=box;stableSince=now;
        }
        if(valid()&&(reduced||now-stableSince>=100)){mark();return;}
        if(now<until)frame=requestAnimationFrame(settled);
        else expires=setTimeout(cancel,6000);
      }
      frame=requestAnimationFrame(settled);
    }
    document.addEventListener('keydown',escape);
    document.addEventListener('visibilitychange',cancel);
    window.addEventListener('wheel',cancel,{passive:true});
    window.addEventListener('touchstart',cancel,{passive:true});
    locate();
    return clear;
  },[request,module,onDone,onDock,launcher,option]);
  if(!option||quiet)return null;
  return <p className="support-guide-status" role="status">{conversationOrigin(request.source)&&<small className="support-origin">Fonte: {conversationOrigin(request.source)} · </small>}{marked?
    <>Opção destacada: <strong>{option.label}</strong>. {option.tip}</>:
    <>Se <strong>{option.label}</strong> não estiver visível e disponível nesta tela, não será destacada. {option.tip}</>}</p>;
}
