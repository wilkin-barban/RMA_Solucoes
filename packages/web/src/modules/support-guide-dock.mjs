// Temporary anchor for the guide. It is intentionally independent of the operator's saved position.
const margin=8, gap=8;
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
  // Prefer a side dock: a horizontal arm reads far better than a vertical one,
  // and the glove is drawn pointing sideways. Vertical only when no side fits.
  const side=options.filter(p=>p.direction==='left'||p.direction==='right');
  const pool=side.length?side:options;
  const dock=pool.sort((a,b)=>distance(a)-distance(b))[0];
  if(dock)return {...dock,x:clamp(Math.round(dock.x),minX,maxX),y:clamp(Math.round(dock.y),minY,maxY)};
  // No side fits without covering the control (full-width rows, small screens):
  // dock in the nearest free corner area instead of vanishing, still pointing.
  const cx=(left+right)/2, cy=(top+bottom)/2;
  const fx=clamp(cx-w/2,minX,maxX), fy=clamp(bottom+gap,minY,maxY);
  const above=clamp(top-gap-h,minY,maxY);
  const useBelow=Math.abs(fy+ h/2-cy)<=Math.abs(above+h/2-cy);
  return {x:Math.round(fx),y:Math.round(useBelow?fy:above),direction:useBelow?'up':'down',fallback:true};
}

// Touch the near edge of the registered control, just inside its outline.
export function guideTip(target,dock,viewport) {
  const left=Math.max(target.left,viewport.left), top=Math.max(target.top,viewport.top);
  const right=Math.min(target.right,viewport.left+viewport.width);
  const bottom=Math.min(target.bottom,viewport.top+viewport.height);
  if(right<=left||bottom<=top)return null;
  const midX=(left+right)/2, midY=(top+bottom)/2;
  const insetX=Math.min(2,(right-left)/2), insetY=Math.min(2,(bottom-top)/2);
  const points={right:[left+insetX,midY],left:[right-insetX,midY],down:[midX,top+insetY],up:[midX,bottom-insetY]};
  if(!Object.hasOwn(points,dock.direction))return null;
  const [pointX,pointY]=points[dock.direction];
  return {pointX,pointY};
}
