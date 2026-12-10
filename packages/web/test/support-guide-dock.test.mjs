import test from 'node:test';
import assert from 'node:assert/strict';
import { guideDock } from '../src/modules/support-guide-dock.mjs';

const launcher={left:660,top:490,width:52,height:52};
const desktop={left:0,top:0,width:720,height:560};
test('guide docks next to the target, not over it, facing the nearby control',()=>{
  const target={left:350,right:480,top:225,bottom:265};
  assert.deepEqual(guideDock(target,launcher,desktop),{x:496,y:219,direction:'left'});
});
test('guide stays in the mobile visible area, even with a full-width control',()=>{
  const vp={left:140,top:120,width:240,height:330};
  const target={left:135,right:390,top:220,bottom:260};
  const dock=guideDock(target,{left:300,top:400,width:52,height:52},vp);
  assert.equal(dock.direction,'up');
  assert.ok(dock.y>=target.bottom+16 && dock.y+52<vp.top+vp.height);
  assert.ok(dock.x>=vp.left+8 && dock.x+52<=vp.left+vp.width-8);
});
test('no movement is suggested when no dock can fit without covering the control',()=>{
  assert.equal(guideDock({left:4,right:196,top:5,bottom:97},launcher,{left:0,top:0,width:200,height:106}),null);
  assert.equal(guideDock({left:400,right:510,top:40,bottom:60},launcher,{left:0,top:0,width:200,height:300}),null);
});
