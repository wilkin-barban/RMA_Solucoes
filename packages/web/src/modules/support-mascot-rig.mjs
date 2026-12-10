// Hand-traced local coordinates measured in each 180 × 180 cell of the existing atlas.
// Hands attach at the wrist; all other pixels of the illustration remain unchanged.
const eyes = {
  greeting:[[81,73],[103,73]],ready:[[82,73],[106,73]],thinking:[[77,73],[100,73]],
  pointing:[[81,73],[103,73]],notice:[[79,77],[100,77]],explaining:[[80,77],[106,78]],
  concerned:[[80,77],[104,77]],pleased:[[77,80],[102,80]]
};
const arms = {
  greeting:{pivot:[145,88], cut:'M134 83 Q135 86 142 90 Q149 96 157 93 L176 80 L176 51 L143 50 L135 65 Z'},
  pointing:{pivot:[143,94], cut:'M132 90 Q138 95 144 97 L157 97 L176 79 L176 63 L145 62 L137 71 Z'},
  explaining:{pivot:[142,100], cut:'M132 96 Q138 102 145 102 L156 99 L176 89 L176 73 L148 73 L137 80 Z'},
  cheering:{pivot:[147,73], cut:'M138 70 Q144 75 149 77 L159 77 L170 64 L171 41 L147 37 L137 51 Z'}
};
const mouth = {center:[94,101],cut:'M88 94 Q94 90 100 95 Q104 102 99 110 Q94 114 89 110 Q85 102 88 94 Z'};
const config = Object.freeze(Object.fromEntries([
  ...Object.keys(eyes),'cheering'
].map(pose=>[pose,Object.freeze({
  eyes:eyes[pose]??[], arm:arms[pose]??null, mouth:pose==='explaining'?mouth:null
})])));

export function mascotRig(pose) {
  return Object.hasOwn(config,pose)?config[pose]:config.ready;
}

// Landmarks in the pointing glove's source cell. The index finger lands on
// the guide point; the wrist and arm follow independently of the body.
export const pointingGlove=Object.freeze({
  tip:[171.5,74], wrist:[143,94], cut:arms.pointing.cut
});

export function pointingGeometry(dock) {
  if(!dock || ![dock.x,dock.y,dock.pointX,dock.pointY,dock.width,dock.height].every(Number.isFinite)||
    dock.width<=0||dock.height<=0||!['left','right','up','down'].includes(dock.direction))return null;
  const x=(dock.pointX-dock.x)*180/dock.width, y=(dock.pointY-dock.y)*180/dock.height;
  const sx=dock.direction==='left'?47:133, sy=106;
  const dx=x-sx, dy=y-sy, length=Math.hypot(dx,dy);
  if(length<1)return null;
  const ux=dx/length, uy=dy/length;
  const native=Math.hypot(pointingGlove.tip[0]-pointingGlove.wrist[0],pointingGlove.tip[1]-pointingGlove.wrist[1]);
  const handLength=Math.max(21,Math.min(35,length*.63));
  const angle=(Math.atan2(dy,dx)-Math.atan2(pointingGlove.tip[1]-pointingGlove.wrist[1],pointingGlove.tip[0]-pointingGlove.wrist[0]))*180/Math.PI;
  const wristX=x-ux*handLength, wristY=y-uy*handLength;
  // The vertical drawing bends near the rim instead of crossing the face.
  const bend=dock.direction==='up'||dock.direction==='down'?37:8;
  const round=n=>Math.round(n*1000)/1000;
  return {x,y,angle,scale:handLength/native,
    arm:'M'+sx+' '+sy+' Q'+(sx+(dock.direction==='left'?-bend:bend))+' '+round((sy+wristY)/2)+' '+round(wristX)+' '+round(wristY)};
}
