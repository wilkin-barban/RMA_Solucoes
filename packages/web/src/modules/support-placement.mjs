const margin=8, gap=8, launcher=54;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function chatPlacement([x,y], viewport) {
  const {left,top,width,height}=viewport;
  const panelWidth=Math.max(1,Math.min(400,width-2*margin));
  const minY=top+margin, maxY=top+height-margin;
  const anchorY=clamp(y,minY,Math.max(minY,maxY-launcher));
  const above=Math.max(0,anchorY-gap-minY);
  const below=Math.max(0,maxY-anchorY-launcher-gap);
  const direction=above>=Math.min(320,below) ? 'above' : 'below';
  return {
    left:clamp(x+(launcher-panelWidth)/2,left+margin,Math.max(left+margin,left+width-margin-panelWidth)),
    top:direction==='above'?Math.max(minY,anchorY-gap):Math.min(maxY,anchorY+launcher+gap),
    width:panelWidth,maxHeight:Math.max(1,Math.min(448,direction==='above'?above:below)),direction
  };
}
