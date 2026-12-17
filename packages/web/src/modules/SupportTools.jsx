import { conversationOrigin } from './support-chat-origin.mjs';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { guideDock, guideTip } from './support-guide-dock.mjs';
import { GUIDE_APPEAR_WINDOW_MS, guideOptions, modalOpen, radarKey, radarLabel, resolveGuideTarget } from './support-assistance.mjs';

export function useRadar(revision,paused,module){
  const [result,setResult]=useState(null),[total,setTotal]=useState(0),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(paused)return;
    let active=true,busy=false;
    const load=async()=>{
      if(!active||busy||document.visibilityState==='hidden'||document.querySelector('[aria-modal="true"]'))return;
      busy=true;
      try{
        const data=await api.supportRadar();
        // The radar answers at most three items by design; `total` is how
        // many pendencies exist, so the panel can say what it is not
        // showing (auditoria post-#52, H2).
        if(active){setResult(data.items.filter(item=>radarLabel(item.code)));setTotal(Number.isFinite(data.total)?data.total:data.items.length);setFailed(false);}
      }catch{if(active){setResult(null);setTotal(0);setFailed(true);}}
      finally{busy=false;}
    };
    const start=setTimeout(load,300),repeat=setInterval(load,60000);
    return ()=>{active=false;clearTimeout(start);clearInterval(repeat);};
  },[revision,paused,retry,module]);
  return {items:result,total,failed,reload:()=>setRetry(value=>value+1)};
}

export function RadarItems({items,onOpen,clients=[]}){
  // The radar projection carries ids only; the name is read from the list the
  // panel already has, so two pending closings never read as duplicates
  // without a client (auditoria final 17/12). Repeated keys collapse to one.
  const unique=[...new Map((items??[]).map(item=>[radarKey(item),item])).values()];
  return <ul className="support-radar-items">{unique.map(item=><li key={radarKey(item)}>
    <button data-support-explain="mascot-radar-link" type="button" className="btn" onClick={()=>onOpen(item)}>
      <span>{radarLabel(item.code)}</span>
      <small>{clients.find(client=>client.id===item.clientId)?.name ?? 'Cliente'} · {item.until?item.until.split('-').reverse().join('/'):item.month.split('-').reverse().join('/')}</small>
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
    const persistent=Boolean(request.persistent);
    const resolveOpts=persistent?{allowFirst:true,allowDisabled:true}:{};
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
      if(!target||blocked()||resolveGuideTarget(root,module,request.id,true,mascot,resolveOpts)!==target)return false;
      const box=target.getBoundingClientRect(), v=viewport();
      const x=(box.left+box.right)/2,y=(box.top+box.bottom)/2;
      return x>=v.left&&x<v.left+v.width&&y>=v.top&&y<v.top+v.height;
    };
    function clear(){
      stopped=true;
      target?.removeAttribute('data-support-marked');
      onDock(null);if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(frame);clearInterval(timer);clearTimeout(expires);clearTimeout(waitTimer);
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
      timer=setInterval(()=>{
        if(blocked()){if(!persistent)cancel();return;}
        // Re-resolve: rows re-render, controls enable/disable, the operator scrolls.
        const again=resolveGuideTarget(root,module,request.id,false,null,resolveOpts);
        if(again&&again!==target){target.removeAttribute('data-support-marked');target=again;target.setAttribute('data-support-marked','true');}
        if(!again){if(persistent){onDock(null);return;}cancel();return;}
        dock();
      },160);
      // A tutorial step points until the operator moves on; only the chat guide expires.
      if(!persistent)expires=setTimeout(cancel,8000);
    }
    function locate(){
      if(blocked()){cancel();return;}
      target=resolveGuideTarget(root,module,request.id,false,null,resolveOpts);
      if(!target&&(persistent||(request.wait&&Date.now()<deadline))){waitTimer=setTimeout(locate,persistent?350:100);return;}
      if(!target){expires=setTimeout(cancel,6000);return;}
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const v=viewport(), rect=target.getBoundingClientRect();
      if(valid()&&rect.top>=v.top+10&&rect.bottom<=v.top+v.height-10){mark();return;}
      target.scrollIntoView({block:'center',inline:'nearest',behavior:reduced?'instant':'smooth'});
      let previous=null, stableSince=performance.now();
      const until=stableSince+1400;
      function settled(now){
        if(stopped)return;
        if(blocked()||resolveGuideTarget(root,module,request.id,false,null,resolveOpts)!==target){if(persistent){waitTimer=setTimeout(locate,400);return;}cancel();return;}
        const box=target.getBoundingClientRect();
        if(!previous||Math.abs(previous.top-box.top)>.5||Math.abs(previous.left-box.left)>.5){
          previous=box;stableSince=now;
        }
        if(valid()&&(reduced||now-stableSince>=100)){mark();return;}
        if(now<until)frame=typeof requestAnimationFrame==='function'?requestAnimationFrame(settled):setTimeout(()=>settled(performance.now()),16);
        else if(persistent){waitTimer=setTimeout(locate,400);}else expires=setTimeout(cancel,6000);
      }
      frame=typeof requestAnimationFrame==='function'?requestAnimationFrame(settled):setTimeout(()=>settled(performance.now()),16);
    }
    document.addEventListener('keydown',escape);
    document.addEventListener('visibilitychange',cancel);
    if(!persistent){
      window.addEventListener('wheel',cancel,{passive:true});
      window.addEventListener('touchstart',cancel,{passive:true});
    }
    locate();
    return clear;
  },[request,module,onDone,onDock,launcher,option]);
  if(!option||quiet)return null;
  return <p className="support-guide-status" role="status">{conversationOrigin(request.source)&&<small className="support-origin">Fonte: {conversationOrigin(request.source)} · </small>}{marked?
    <>Opção destacada: <strong>{option.label}</strong>. {option.tip}</>:
    <>Se <strong>{option.label}</strong> não estiver visível e disponível nesta tela, não será destacada. {option.tip}</>}</p>;
}
