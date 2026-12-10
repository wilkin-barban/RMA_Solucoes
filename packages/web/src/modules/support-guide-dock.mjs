// Temporary anchor for the guide. It is intentionally independent of the operator's saved position.
const margin=8, gap=16;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function guideDock(target, launcher, viewport) {
  const {left,top,right,bottom}=target, {width:w,height:h}=launcher;
  const minX=viewport.left+margin, minY=viewport.top+margin;
  const maxX=viewport.left+viewport.width-margin-w, maxY=viewport.top+viewport.height-margin-h;
  if(maxX<minX||maxY<minY||right<=viewport.left||left>=viewport.left+viewport.width||
    bottom<=viewport.top||top>=viewport.top+viewport.height)return null;
  const x=clamp((left+right-w)/2,minX,maxX), y=clamp((top+bottom-h)/2,minY,maxY);
  const options=[
    {x:left-gap-w,y,direction:'right'}, {x:right+gap,y,direction:'left'},
    {x,y:top-gap-h,direction:'down'}, {x,y:bottom+gap,direction:'up'}
  ].filter(p=>p.x>=minX&&p.x<=maxX&&p.y>=minY&&p.y<=maxY);
  const distance=p=>Math.hypot(p.x-launcher.left,p.y-launcher.top);
  const dock=options.sort((a,b)=>distance(a)-distance(b))[0];
  return dock?{...dock,x:clamp(Math.round(dock.x),minX,maxX),y:clamp(Math.round(dock.y),minY,maxY)}:null;
}
