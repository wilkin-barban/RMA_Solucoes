const margin=8, gap=8;
// Mascot legibility: the launcher grew from 68px so the idle props read at
// real size. Narrow viewports keep a smaller cap so it covers less content.
// support.css mirrors these two sizes; keep them in sync.
export const launcherSizeForViewport=width=>width<=640?76:88;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function chatPlacement([x,y], viewport) {
  const {left,top,width,height}=viewport;
  const launcher=launcherSizeForViewport(width);
  // R8-H05: a slightly narrower/shorter chat covers less of the cards behind it.
  const panelWidth=Math.max(1,Math.min(380,width-2*margin));
  const minY=top+margin, maxY=top+height-margin;
  const anchorY=clamp(y,minY,Math.max(minY,maxY-launcher));
  const above=Math.max(0,anchorY-gap-minY);
  const below=Math.max(0,maxY-anchorY-launcher-gap);
  const direction=above>=Math.min(320,below) ? 'above' : 'below';
  return {
    left:clamp(x+(launcher-panelWidth)/2,left+margin,Math.max(left+margin,left+width-margin-panelWidth)),
    top:direction==='above'?Math.max(minY,anchorY-gap):Math.min(maxY,anchorY+launcher+gap),
    width:panelWidth,maxHeight:Math.max(1,Math.min(420,direction==='above'?above:below)),direction
  };
}

/** R8-H05: invitation/notice bubbles are anchored to the mascot itself, so they
 * follow it when dragged instead of staying pinned to the corner over actions.
 * The bubble sits beside/above the launcher, never on top of it, clamped to the
 * viewport. `size` is the bubble's approximate box. */
export function nudgePlacement([x,y], viewport, size={width:320,height:150}) {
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
  return {
    left:clamp(anchorX+launcher-bubbleWidth,left+margin,Math.max(left+margin,left+width-margin-bubbleWidth)),
    top:bubbleTop,width:bubbleWidth,
    direction:fitsAbove?'above':'below'
  };
}
