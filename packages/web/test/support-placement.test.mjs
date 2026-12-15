import test from 'node:test';
import assert from 'node:assert/strict';
import { chatPlacement, launcherSizeForViewport } from '../src/modules/support-placement.mjs';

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
