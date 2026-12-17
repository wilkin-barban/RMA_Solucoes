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
          <stop stopColor="#f1c69f"/><stop offset="1" stopColor="#f6dcb3"/>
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
        <ellipse rx="7" ry="9.4" fill="#edc695"/>
        <path d="M-6 0Q0 5 6 0" fill="none" stroke="#503124" strokeWidth="1.9" strokeLinecap="round"/>
      </g>)}
    </g>}
  </svg>;
}

function PreciseHand({point}) {
  const id=useId();
  return <svg className="support-mascot-precision" viewBox="0 0 180 180" aria-hidden="true" focusable="false"
    data-tip-x={point.x} data-tip-y={point.y}>
    <defs><clipPath id={id+'-clip'}><path d={pointingGlove.cut}/></clipPath></defs>
    <path d={point.arm} fill="none" stroke="#653a2c" strokeWidth="11" strokeLinecap="round"/>
    <path d={point.arm} fill="none" stroke="#d59a72" strokeWidth="7.4" strokeLinecap="round"/>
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
    <circle cx="138" cy="118" r="34" fill="#12384a" stroke="#ffb86e" strokeWidth="7"/>
    <path d="M112 136a30 30 0 0 1 52 0" fill="none" stroke="#7fd08c" strokeWidth="7" strokeLinecap="round"/>
    <g className="support-mascot-gauge-needle"><path d="M138 118 158 96" stroke="#ff7a59" strokeWidth="7" strokeLinecap="round"/></g>
    <circle cx="138" cy="118" r="7" fill="#ffb86e"/>
  </svg>;
  if(act==='wrench')return <svg {...common}>
    <g className="support-mascot-wrench">
      <path d="M112 140 148 94" stroke="#0d2a38" strokeWidth="19" strokeLinecap="round"/>
      <path d="M112 140 148 94" stroke="#d7e4ea" strokeWidth="14" strokeLinecap="round"/>
      <path d="M148 94a20 20 0 1 1 19-24l-12 13 11 11z" fill="#d7e4ea" stroke="#0d2a38" strokeWidth="4" strokeLinejoin="round"/>
    </g>
    <polygon points="158,58 174,68 174,88 158,98 142,88 142,68" fill="#12384a" stroke="#ffb86e" strokeWidth="8" strokeLinejoin="round"/>
  </svg>;
  if(act==='visor')return <svg {...common}>
    <path className="support-mascot-sparkle" d="M130 34l6 18 18 6-18 6-6 18-6-18-18-6 18-6z" fill="#ffe1a8" stroke="#b97a1e" strokeWidth="3" strokeLinejoin="round"/>
    <path className="support-mascot-sparkle support-mascot-sparkle--late" d="M48 26l5 14 14 5-14 5-5 14-5-14-14-5 14-5z" fill="#ffe1a8" stroke="#b97a1e" strokeWidth="3" strokeLinejoin="round"/>
  </svg>;
  if(act==='yawn')return <svg {...common}>
    <text className="support-mascot-zzz" x="118" y="58" fontSize="46" fontWeight="800" fill="#ffb86e" stroke="#0d2a38" strokeWidth="6" paintOrder="stroke">z</text>
    <text className="support-mascot-zzz support-mascot-zzz--late" x="144" y="36" fontSize="34" fontWeight="800" fill="#ffd9a8" stroke="#0d2a38" strokeWidth="5" paintOrder="stroke">z</text>
  </svg>;
  if(act==='checklist')return <svg {...common}>
    <rect x="108" y="74" width="62" height="80" rx="9" fill="#f4ead8" stroke="#12384a" strokeWidth="6"/>
    <path d="M120 96h38M120 116h38M120 136h24" stroke="#7d97a5" strokeWidth="7" strokeLinecap="round"/>
    <path className="support-mascot-check" d="M118 114l11 12 22-25" fill="none" stroke="#2e8b47" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
  if(act==='valve')return <svg {...common}>
    <g className="support-mascot-valve">
      <circle cx="140" cy="112" r="33" fill="none" stroke="#0d2a38" strokeWidth="15"/>
      <circle cx="140" cy="112" r="33" fill="none" stroke="#ff7a59" strokeWidth="10"/>
      <path d="M140 79v66M107 112h66M117 89l46 46M163 89l-46 46" stroke="#ff7a59" strokeWidth="9" strokeLinecap="round"/>
    </g>
    <circle cx="140" cy="112" r="11" fill="#ffb86e" stroke="#0d2a38" strokeWidth="4"/>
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
      <circle cx="10" cy="10" r="9" fill="#12384a" stroke="#ffb86e"/>
      <path d="M5 10h9m-4-4 4 4-4 4" fill="none" stroke="#ffb86e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>}
  </span>;
}
