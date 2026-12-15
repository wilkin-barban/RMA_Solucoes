import { useId } from 'react';
import { mascotPose } from './support-mascot-art.mjs';
import { mascotRig, pointingGeometry, pointingGlove } from './support-mascot-rig.mjs';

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

export function MascotArt({mode,direction,gestureKey,dock}) {
  const frame=mascotPose(mode,direction);
  const point=mode==='pointing'?pointingGeometry(dock):null;
  return <span aria-hidden="true" className="support-mascot-art" data-mode={mode} data-pose={frame.pose} data-direction={frame.direction}>
    <span className="support-mascot-motion">
      <PoseRig frame={frame} variant="support-mascot-base" hideHand={Boolean(point)} gestureKey={gestureKey} key={frame.pose}/>
      {mode==='idle'&&<>
        <PoseRig frame={mascotPose('listening')} variant="support-mascot-wave"/>
        <PoseRig frame={mascotPose('pleased')} variant="support-mascot-pleased"/>
      </>}
    </span>
    {point&&<PreciseHand point={point} key={dock.x+'-'+dock.y}/>}
    {frame.direction&&!point&&<svg className="support-mascot-chevron" viewBox="0 0 20 20" focusable="false">
      <circle cx="10" cy="10" r="9" fill="#12384a" stroke="#ffb86e"/>
      <path d="M5 10h9m-4-4 4 4-4 4" fill="none" stroke="#ffb86e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>}
  </span>;
}
