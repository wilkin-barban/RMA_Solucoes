const margin=8, gap=8;
// Mascot legibility: the launcher grew from 68px so the idle props read at
// real size. Narrow viewports keep a smaller cap so it covers less content.
// support.css mirrors these two sizes; keep them in sync.
export const launcherSizeForViewport=width=>width<=640?76:88;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

/** Home corner: clear of the scrollbar, re-anchored on every resize when the
 * operator never dragged the mascot. Clamping the old absolute coordinates
 * instead stranded it mid-screen after 1920 -> 500 -> 1920. */
export function defaultLauncherPosition(viewport) {
  const {width,height}=viewport, launcher=launcherSizeForViewport(width);
  return [clamp(width-launcher-20,margin,Math.max(margin,width-launcher-margin)),
          clamp(height-launcher-20,margin,Math.max(margin,height-launcher-margin))];
}
export function clampLauncherPosition([x,y], viewport) {
  const {width,height}=viewport, launcher=launcherSizeForViewport(width);
  return [clamp(x,margin,Math.max(margin,width-launcher-margin)),
          clamp(y,margin,Math.max(margin,height-launcher-margin))];
}
const fraction=(value,size,launcher)=>{const range=size-launcher-2*margin;return range>0?clamp((value-margin)/range,0,1):0;};
const fromFraction=(f,size,launcher)=>Math.round(margin+f*Math.max(0,size-launcher-2*margin));
/** A dragged position keeps its relative place across resizes (and clamps
 * inside the new viewport); the default home simply re-anchors to the corner. */
export function resizeLauncherPosition(pos, previous, next, custom) {
  if(!custom)return defaultLauncherPosition(next);
  const before=launcherSizeForViewport(previous.width), after=launcherSizeForViewport(next.width);
  return clampLauncherPosition([
    fromFraction(fraction(pos[0],previous.width,before),next.width,after),
    fromFraction(fraction(pos[1],previous.height,before),next.height,after)],next);
}
/** Persisted as fractions of the available range so a position saved on one
 * screen lands proportionally on another; legacy [x,y] arrays still load. */
export function serializeLauncherPosition(pos, viewport) {
  const launcher=launcherSizeForViewport(viewport.width);
  return {fx:fraction(pos[0],viewport.width,launcher),fy:fraction(pos[1],viewport.height,launcher)};
}
export function restoreLauncherPosition(saved, viewport) {
  if(saved&&Number.isFinite(saved.fx)&&Number.isFinite(saved.fy)){
    const launcher=launcherSizeForViewport(viewport.width);
    return {pos:clampLauncherPosition([
      fromFraction(clamp(saved.fx,0,1),viewport.width,launcher),
      fromFraction(clamp(saved.fy,0,1),viewport.height,launcher)],viewport),custom:true};
  }
  if(Array.isArray(saved)&&saved.length===2&&saved.every(Number.isFinite))
    return {pos:clampLauncherPosition(saved,viewport),custom:true};
  return {pos:defaultLauncherPosition(viewport),custom:false};
}

export function chatPlacement([x,y], viewport) {
  const {left,top,width,height}=viewport;
  const launcher=launcherSizeForViewport(width);
  // R8-H05: a slightly narrower/shorter chat covers less of the cards behind it.
  const panelWidth=Math.max(1,Math.min(width<=640?340:380,width-2*margin));
  const minY=top+margin, maxY=top+height-margin;
  const anchorY=clamp(y,minY,Math.max(minY,maxY-launcher));
  const above=Math.max(0,anchorY-gap-minY);
  const below=Math.max(0,maxY-anchorY-launcher-gap);
  const direction=above>=Math.min(320,below) ? 'above' : 'below';
  return {
    left:clamp(x+(launcher-panelWidth)/2,left+margin,Math.max(left+margin,left+width-margin-panelWidth)),
    top:direction==='above'?Math.max(minY,anchorY-gap):Math.min(maxY,anchorY+launcher+gap),
    width:panelWidth,maxHeight:Math.max(1,Math.min(width<=640?Math.round(height*0.62):420,direction==='above'?above:below)),direction
  };
}

/** R8-H05: invitation/notice bubbles are anchored to the mascot itself, so they
 * follow it when dragged instead of staying pinned to the corner over actions.
 * The bubble sits beside/above the launcher, never on top of it, clamped to the
 * viewport. `size` is the bubble's approximate box. */
export function nudgePlacement([x,y], viewport, size={width:272,height:150}) {
  const {left,top,width,height}=viewport;
  const launcher=launcherSizeForViewport(width);
  const bubbleWidth=Math.max(1,Math.min(size.width,width-2*margin));
  const bubbleHeight=Math.max(1,Math.min(size.height,height-2*margin));
  const anchorX=clamp(x,left+margin,Math.max(left+margin,left+width-margin-launcher));
  const anchorY=clamp(y,top+margin,Math.max(top+margin,top+height-margin-launcher));
  const above=anchorY-gap-bubbleHeight, below=anchorY+launcher+gap;
  const fitsAbove=above>=top+margin, fitsBelow=below+bubbleHeight<=top+height-margin;
  // Prefer above (the usual bottom-corner home); fall back below, then clamp.
  const bubbleTop=fitsAbove?above:fitsBelow?below:clamp(above,top+margin,Math.max(top+margin,top+height-margin-bubbleHeight));
  // Grow toward the free side: right-half mascots open leftwards (right edges
  // aligned), left-half mascots open rightwards from their own left edge.
  const preferred=anchorX+launcher/2>=left+width/2?anchorX+launcher-bubbleWidth:anchorX;
  // The placed panel also gets the exact room left under its top: `size` is
  // an estimate, and when the real content outgrows it (a longer radar, a
  // taller type floor) the panel used to keep growing past the bottom edge
  // — 848.9px measured against an 844px viewport once the <small> floor of
  // R1 made the radar lines taller (verificación 27/12/2026). With this
  // maxHeight the box fits by construction and the panel scrolls inside.
  const maxHeight=Math.max(1,top+height-margin-bubbleTop);
  return {
    left:clamp(preferred,left+margin,Math.max(left+margin,left+width-margin-bubbleWidth)),
    top:bubbleTop,width:bubbleWidth,maxHeight,
    direction:fitsAbove?'above':'below'
  };
}
