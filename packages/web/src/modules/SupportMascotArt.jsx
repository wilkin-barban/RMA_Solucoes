import { useId } from 'react';
import { mascotPose } from './support-mascot-art.mjs';
import { mascotRig, pointingGeometry, pointingGlove } from './support-mascot-rig.mjs';
import { idleActById } from './support-mascot-idle.mjs';

const atlas = import.meta.url && new URL('./assets/rma-mascot.webp',import.meta.url).href;

function PoseRig({frame, variant='', gestureKey, hideHand=false}) {
  const id=useId();
  const {eyes,arm,mouth}=mascotRig(frame.pose);
  const [column,row]=frame.position.split(' ').map(value=>Number.parseInt(value,10)/50);
  const mouthOrigin=mouth?mouth.center.map(n=>n+'px').join(' '):undefined;
  return <svg className={'support-mascot-pose '+variant} data-mirror={frame.mirror||undefined}
    aria-hidden="true" focusable="false" viewBox="0 0 180 180">
    <defs>
      <image id={id+'-paint'} href={atlas} x={-180*column} y={-180*row} width="540" height="540" />
      {arm&&<clipPath id={id+'-hand'}><path d={arm.cut}/></clipPath>}
      {mouth&&<clipPath id={id+'-mouth'}><path d={mouth.cut}/></clipPath>}
      {arm&&<mask id={id+'-body'} maskUnits="userSpaceOnUse" x="0" y="0" width="180" height="180">
        <rect width="180" height="180" fill="white"/>
        <path d={arm.cut} fill="black"/>
      </mask>}
      {mouth&&<>
        <radialGradient id={id+'-cheek'}>
          <stop style={{stopColor:'var(--color-mascot-cheek)'}}/><stop offset="1" style={{stopColor:'var(--color-mascot-cheek-light)'}}/>
        </radialGradient>
        <radialGradient id={id+'-fade'}>
          <stop offset=".64" stopColor="white"/><stop offset="1" stopColor="black"/>
        </radialGradient>
        <mask id={id+'-lip-blend'} maskUnits="userSpaceOnUse" x="0" y="0" width="180" height="180">
          <ellipse cx="94" cy="102" rx="12" ry="14" fill={'url(#'+id+'-fade)'}/>
        </mask>
      </>}
    </defs>
    <use href={'#'+id+'-paint'} mask={arm?'url(#'+id+'-body)':undefined}/>
    {mouth&&<g className="support-mascot-mouth-live" key={'mouth-'+gestureKey} mask={'url(#'+id+'-lip-blend)'}>
      <ellipse cx="94" cy="102" rx="13" ry="15" fill={'url(#'+id+'-cheek)'}/>
      <g style={{transformOrigin:mouthOrigin}} className="support-mascot-jaw">
        <use href={'#'+id+'-paint'} clipPath={'url(#'+id+'-mouth)'}/>
      </g>
    </g>}
    {arm&&!hideHand&&<g className="support-mascot-hand" style={{transformOrigin:arm.pivot.map(p=>p+'px').join(' ')}} key={'hand-'+gestureKey}>
      <use href={'#'+id+'-paint'} clipPath={'url(#'+id+'-hand)'}/>
    </g>}
    {eyes.length>0&&<g className="support-mascot-eyelids">
      {eyes.map(([x,y],index)=><g key={index+'-'+x+'-'+y} transform={'translate('+x+' '+y+')'}>
        <ellipse rx="7" ry="9.4" style={{fill:'var(--color-mascot-skin)'}}/>
        <path d="M-6 0Q0 5 6 0" fill="none" style={{stroke:'var(--color-mascot-brown-deep)'}} strokeWidth="1.9" strokeLinecap="round"/>
      </g>)}
    </g>}
  </svg>;
}

function PreciseHand({point}) {
  const id=useId();
  return <svg className="support-mascot-precision" viewBox="0 0 180 180" aria-hidden="true" focusable="false"
    data-tip-x={point.x} data-tip-y={point.y}>
    <defs><clipPath id={id+'-clip'}><path d={pointingGlove.cut}/></clipPath></defs>
    <path d={point.arm} fill="none" style={{stroke:'var(--color-mascot-brown)'}} strokeWidth="11" strokeLinecap="round"/>
    <path d={point.arm} fill="none" style={{stroke:'var(--color-mascot-skin-shadow)'}} strokeWidth="7.4" strokeLinecap="round"/>
    <g transform={'translate('+point.x+' '+point.y+') rotate('+point.angle+') scale('+(point.flip?-point.scale:point.scale)+' '+point.scale+') translate(-'+pointingGlove.tip.join(' -')+')'}>
      <image href={atlas} x="0" y="-180" width="540" height="540" clipPath={'url(#'+id+'-clip)'}/>
    </g>
  </svg>;
}

// Idle props drawn over the existing atlas, inside the launcher box: they
// never intercept clicks and never push layout around.
function IdleProp({act}) {
  const common={className:'support-mascot-idle-prop support-mascot-idle-prop--'+act,viewBox:'0 0 180 180','aria-hidden':'true',focusable:'false'};
  if(act==='gauge')return <svg {...common}>
    <circle cx="138" cy="118" r="34" style={{fill:'var(--color-mascot-panel)',stroke:'var(--color-accent-soft)'}} strokeWidth="7"/>
    <path d="M112 136a30 30 0 0 1 52 0" fill="none" style={{stroke:'var(--color-mascot-leaf)'}} strokeWidth="7" strokeLinecap="round"/>
    <g className="support-mascot-gauge-needle"><path d="M138 118 158 96" style={{stroke:'var(--color-mascot-coral)'}} strokeWidth="7" strokeLinecap="round"/></g>
    <circle cx="138" cy="118" r="7" style={{fill:'var(--color-accent-soft)'}}/>
  </svg>;
  if(act==='wrench')return <svg {...common}>
    <g className="support-mascot-wrench">
      <path d="M112 140 148 94" style={{stroke:'var(--color-mascot-outline)'}} strokeWidth="19" strokeLinecap="round"/>
      <path d="M112 140 148 94" style={{stroke:'var(--color-mascot-steel)'}} strokeWidth="14" strokeLinecap="round"/>
      <path d="M148 94a20 20 0 1 1 19-24l-12 13 11 11z" style={{fill:'var(--color-mascot-steel)',stroke:'var(--color-mascot-outline)'}} strokeWidth="4" strokeLinejoin="round"/>
    </g>
    <polygon points="158,58 174,68 174,88 158,98 142,88 142,68" style={{fill:'var(--color-mascot-panel)',stroke:'var(--color-accent-soft)'}} strokeWidth="8" strokeLinejoin="round"/>
  </svg>;
  if(act==='visor')return <svg {...common}>
    <path className="support-mascot-sparkle" d="M130 34l6 18 18 6-18 6-6 18-6-18-18-6 18-6z" style={{fill:'var(--color-mascot-spark)',stroke:'var(--color-mascot-bronze)'}} strokeWidth="3" strokeLinejoin="round"/>
    <path className="support-mascot-sparkle support-mascot-sparkle--late" d="M48 26l5 14 14 5-14 5-5 14-5-14-14-5 14-5z" style={{fill:'var(--color-mascot-spark)',stroke:'var(--color-mascot-bronze)'}} strokeWidth="3" strokeLinejoin="round"/>
  </svg>;
  if(act==='yawn')return <svg {...common}>
    <text className="support-mascot-zzz" x="118" y="58" fontSize="46" fontWeight="800" style={{fill:'var(--color-accent-soft)',stroke:'var(--color-mascot-outline)'}} strokeWidth="6" paintOrder="stroke">z</text>
    <text className="support-mascot-zzz support-mascot-zzz--late" x="144" y="36" fontSize="34" fontWeight="800" style={{fill:'var(--color-mascot-spark-soft)',stroke:'var(--color-mascot-outline)'}} strokeWidth="5" paintOrder="stroke">z</text>
  </svg>;
  if(act==='checklist')return <svg {...common}>
    <rect x="108" y="74" width="62" height="80" rx="9" style={{fill:'var(--color-mascot-paper)',stroke:'var(--color-mascot-panel)'}} strokeWidth="6"/>
    <path d="M120 96h38M120 116h38M120 136h24" style={{stroke:'var(--color-mascot-slate)'}} strokeWidth="7" strokeLinecap="round"/>
    <path className="support-mascot-check" d="M118 114l11 12 22-25" fill="none" style={{stroke:'var(--color-mascot-check)'}} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
  if(act==='valve')return <svg {...common}>
    <g className="support-mascot-valve">
      <circle cx="140" cy="112" r="33" fill="none" style={{stroke:'var(--color-mascot-outline)'}} strokeWidth="15"/>
      <circle cx="140" cy="112" r="33" fill="none" style={{stroke:'var(--color-mascot-coral)'}} strokeWidth="10"/>
      <path d="M140 79v66M107 112h66M117 89l46 46M163 89l-46 46" style={{stroke:'var(--color-mascot-coral)'}} strokeWidth="9" strokeLinecap="round"/>
    </g>
    <circle cx="140" cy="112" r="11" style={{fill:'var(--color-accent-soft)',stroke:'var(--color-mascot-outline)'}} strokeWidth="4"/>
  </svg>;
  return null;
}

export function MascotArt({mode,direction,gestureKey,dock,idleAct,idlePhase}) {
  const act=idleActById(idleAct);
  // 'enter'/'play' hold the stage in idle mode; 'exit' is rendered as its own
  // layer over whatever pose comes next, so an act always fades out through
  // the neutral pose instead of vanishing mid-gesture.
  const exiting=Boolean(act&&idlePhase==='exit');
  const live=Boolean(act&&mode==='idle'&&!exiting);
  const frame=live?mascotPose(act.pose):mascotPose(mode,direction);
  const point=mode==='pointing'?pointingGeometry(dock):null;
  return <span aria-hidden="true" className="support-mascot-art" data-mode={mode} data-pose={frame.pose} data-direction={frame.direction} data-idle-act={live?act.id:undefined} data-idle-phase={act?idlePhase:undefined}>
    <span className="support-mascot-motion">
      <PoseRig frame={frame} variant="support-mascot-base" hideHand={Boolean(point)} gestureKey={gestureKey} key={frame.pose}/>
      {mode==='idle'&&!live&&<>
        <PoseRig frame={mascotPose('listening')} variant="support-mascot-wave"/>
        <PoseRig frame={mascotPose('pleased')} variant="support-mascot-pleased"/>
      </>}
    </span>
    {live&&<IdleProp act={act.id}/>}
    {exiting&&<span className="support-mascot-act-exit" data-idle-exit={act.id}>
      <PoseRig frame={mascotPose(act.pose)} variant="support-mascot-base"/>
      <IdleProp act={act.id}/>
    </span>}
    {point&&<PreciseHand point={point} key={dock.x+'-'+dock.y}/>}
    {frame.direction&&!point&&<svg className="support-mascot-chevron" viewBox="0 0 20 20" focusable="false">
      <circle cx="10" cy="10" r="9" style={{fill:'var(--color-mascot-panel)',stroke:'var(--color-accent-soft)'}}/>
      <path d="M5 10h9m-4-4 4 4-4 4" fill="none" style={{stroke:'var(--color-accent-soft)'}} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>}
  </span>;
}
