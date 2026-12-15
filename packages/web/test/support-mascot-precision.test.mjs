import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guideDock,guideTip} from '../src/modules/support-guide-dock.mjs';
import {pointingGeometry,pointingGlove} from '../src/modules/support-mascot-rig.mjs';

test('the index fingertip lands on the actual button from all four directions',()=>{
  const target={left:130,right:250,top:114,bottom:152},v={left:0,top:0,width:420,height:340};
  const cases=[
    [30,100,'right',132,133], [330,110,'left',248,133],
    [156,20,'down',190,116], [155,240,'up',190,150]
  ];
  for(const [left,top,direction,x,y] of cases){
    const launcher={left,top,width:68,height:68};
    // Side docks are preferred now, so force the vertical docks explicitly:
    // this test pins fingertip geometry for every direction, not dock choice.
    const dock=(direction==='up'||direction==='down')
      ? {x:left,y:top,direction}
      : guideDock(target,launcher,v);
    assert.equal(dock.direction,direction);
    assert.ok(dock.x+68<=target.left||dock.x>=target.right||dock.y+68<=target.top||dock.y>=target.bottom);
    const tip=guideTip(target,dock,v);
    assert.deepEqual(tip,{pointX:x,pointY:y});
    const g=pointingGeometry({...dock,...tip,width:68,height:68});
    assert.ok(Math.abs((dock.x+g.x*68/180)-x)<.01);
    assert.ok(Math.abs((dock.y+g.y*68/180)-y)<.01);
    // The donor hand's direction, after rotation, must coincide with the wrist-to-tip ray.
    const [ix,iy]=pointingGlove.tip, [wx,wy]=pointingGlove.wrist, angle=g.angle*Math.PI/180;
    const gx=(ix-wx)*(g.flip?-1:1), gy=iy-wy;
    const vx=(gx*Math.cos(angle)-gy*Math.sin(angle))*g.scale;
    const vy=(gx*Math.sin(angle)+gy*Math.cos(angle))*g.scale;
    assert.ok(g.scale>=0.95, 'glove reads at launcher size, not a tiny hand');
    assert.equal(g.flip, direction==='left'||direction==='down', 'thumb stays on top');
    const end=g.arm.split(' ').slice(-2).map(Number);
    assert.ok(Math.hypot(g.x-end[0]-vx,g.y-end[1]-vy)<.002);
  }
});
test('a partly clipped or very small target only receives a point within its visible region',()=>{
  const v={left:100,top:100,width:100,height:80};
  assert.deepEqual(guideTip({left:0,right:103,top:20,bottom:101},{direction:'right'},v),{pointX:101.5,pointY:100.5});
  assert.equal(guideTip({left:0,right:60,top:20,bottom:40},{direction:'right'},v),null);
  assert.equal(pointingGeometry({x:0,y:0,pointX:5,pointY:7,width:68,height:68,direction:'unknown'}),null);
});

test('the arm curves gently instead of hooking sideways',()=>{
  for(const direction of ['left','right','up','down']){
    const dock={x:100,y:100,width:68,height:68,direction,
      pointX:direction==='left'?60:direction==='right'?210:134,
      pointY:direction==='up'?55:direction==='down'?215:134};
    const g=pointingGeometry(dock);
    const nums=g.arm.match(/-?\d+\.?\d*/g).map(Number);
    const [sx,sy,cx,cy,wx,wy]=nums;
    // Control point stays near the shoulder-wrist line (capped elbow bend).
    const cross=Math.abs((wx-sx)*(cy-sy)-(wy-sy)*(cx-sx))/Math.hypot(wx-sx,wy-sy);
    assert.ok(cross<=14, direction+': elbow bend capped ('+cross+')');
    assert.deepEqual(g.wrist,[wx,wy]);
  }
});
