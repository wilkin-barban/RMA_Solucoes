import test from 'node:test';
import assert from 'node:assert/strict';
import { chatPlacement, defaultLauncherPosition, launcherSizeForViewport, nudgePlacement, resizeLauncherPosition, restoreLauncherPosition, serializeLauncherPosition } from '../src/modules/support-placement.mjs';

test('dragging the mascot shifts the chat instead of pinning it to the corner',()=>{
 const viewport={left:0,top:0,width:1100,height:760};
 const a=chatPlacement([500,575],viewport),b=chatPlacement([560,610],viewport);
 assert.equal(a.direction,'above');
 assert.equal(b.left-a.left,60);
 assert.equal(b.top-a.top,35);
});
test('the mobile chat opens below a top anchor and above a bottom anchor, inside the screen',()=>{
 const viewport={left:0,top:0,width:390,height:820};
 const top=chatPlacement([8,12],viewport), bottom=chatPlacement([332,745],viewport);
 assert.equal(top.direction,'below');
 assert.equal(top.top,12+76+8,'the full artwork and a gap fit above the open chat');
 assert.equal(bottom.direction,'above');
 for (const p of [top,bottom]) {
   assert.ok(p.left>=8 && p.left+p.width<=382);
   assert.ok((p.direction==='above'?p.top-p.maxHeight:p.top)>=8);
   assert.ok((p.direction==='below'?p.top+p.maxHeight:p.top)<=812);
 }
});
test('an on-screen keyboard and a zoomed viewport still leave the chat usable',()=>{
 const p=chatPlacement([340,745],{left:5,top:240,width:320,height:350});
 assert.equal(p.direction,'above');
 assert.ok(p.left>=13 && p.left+p.width<=317);
 assert.ok(p.top>=248 && p.top<=582 && p.top-p.maxHeight>=248);
 assert.ok(p.maxHeight>200);
});

test('launcher size grows for legibility with a narrow-viewport cap',()=>{
 assert.equal(launcherSizeForViewport(1920),88);
 assert.equal(launcherSizeForViewport(641),88);
 assert.equal(launcherSizeForViewport(640),76);
 assert.equal(launcherSizeForViewport(390),76);
});

test('resize re-anchors the default home to the corner instead of stranding it mid-screen',()=>{
 const wide={width:1920,height:959}, narrow={width:500,height:959};
 const home=defaultLauncherPosition(wide);
 assert.deepEqual(home,[1920-88-20,959-88-20]);
 const shrunk=resizeLauncherPosition(home,wide,narrow,false);
 assert.deepEqual(shrunk,defaultLauncherPosition(narrow),'narrow viewport keeps the corner home');
 assert.deepEqual(resizeLauncherPosition(shrunk,narrow,wide,false),home,'1920 -> 500 -> 1920 returns to the corner');
});

test('resize keeps a dragged position proportional and clamped inside the viewport',()=>{
 const wide={width:1920,height:959}, narrow={width:500,height:700};
 const dragged=[960,480];
 const shrunk=resizeLauncherPosition(dragged,wide,narrow,true);
 assert.ok(shrunk[0]>=8&&shrunk[0]+76<=492&&shrunk[1]>=8&&shrunk[1]+76<=692,'clamped inside the narrow viewport');
 const back=resizeLauncherPosition(shrunk,narrow,wide,true);
 assert.ok(Math.abs(back[0]-dragged[0])<=2&&Math.abs(back[1]-dragged[1])<=2,'round trip restores the dragged spot');
 const cornerDrag=resizeLauncherPosition([1812,851],wide,narrow,true);
 assert.ok(cornerDrag[0]>380&&cornerDrag[1]>560,'a dragged corner stays near the corner, not mid-screen');
});

test('saved positions survive reload proportionally and legacy arrays still load',()=>{
 const wide={width:1920,height:959}, narrow={width:500,height:959};
 const saved=serializeLauncherPosition([960,480],wide);
 const restored=restoreLauncherPosition(saved,narrow);
 assert.equal(restored.custom,true);
 assert.ok(restored.pos[0]>=8&&restored.pos[0]+76<=492);
 assert.deepEqual(restoreLauncherPosition(saved,wide).pos,[960,480]);
 assert.deepEqual(restoreLauncherPosition([520,60],wide),{pos:[520,60],custom:true},'legacy absolute position');
 assert.deepEqual(restoreLauncherPosition([99999,99999],narrow).pos,[500-76-8,959-76-8],'legacy position clamps');
 assert.equal(restoreLauncherPosition(null,wide).custom,false,'no saved position means default home');
 assert.deepEqual(restoreLauncherPosition(null,wide).pos,defaultLauncherPosition(wide));
});

test('the speech bubble uses its real CSS width and grows toward the free side',()=>{
 const viewport={left:0,top:0,width:1920,height:959};
 const corner=nudgePlacement(defaultLauncherPosition(viewport),viewport);
 assert.equal(corner.width,272,'matches min(17rem,100vw-2rem) in support.css');
 assert.equal(corner.left+corner.width,1920-20,'right edge aligns with the mascot, no extra card covered');
 const leftSide=nudgePlacement([20,800],viewport);
 assert.equal(leftSide.left,20,'left-half mascot opens rightwards');
 const narrow=nudgePlacement(defaultLauncherPosition({width:500,height:959}),{left:0,top:0,width:500,height:959});
 assert.ok(narrow.left>=8&&narrow.left+narrow.width<=492,'bubble stays inside a 500px viewport');
});

test('the placed bubble always leaves its box inside the viewport, whatever the content height', () => {
  // The radar panel outgrew its 320px size estimate once the type floor
  // made its lines taller: placed from the estimate, its real box ended at
  // 848.9px in an 844px viewport (reauditoria N1, verificación 27/12/2026).
  // The returned maxHeight is the room actually left under the placed top.
  const viewport = { left: 0, top: 0, width: 390, height: 844 };
  for (const size of [undefined, { width: 272, height: 320 }, { width: 272, height: 900 }]) {
    const placed = nudgePlacement(defaultLauncherPosition(viewport), viewport, size);
    assert.ok(placed.maxHeight > 0, 'there is always room under the top');
    assert.ok(placed.top + placed.maxHeight <= viewport.height - 8, `top ${placed.top} + maxHeight ${placed.maxHeight} fits the viewport`);
  }
});
