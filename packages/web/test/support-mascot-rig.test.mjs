import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mascotRig} from '../src/modules/support-mascot-rig.mjs';

test('face and wrist have separate rig coordinates inside the illustrated pose',()=>{
  for(const pose of ['greeting','ready','thinking','pointing','notice','explaining','concerned','pleased']){
    const {eyes}=mascotRig(pose);
    assert.equal(eyes.length,2);
    assert.ok(eyes[0][0]<eyes[1][0]);
    assert.ok(eyes.flat().every(value=>value>0&&value<180));
  }
  for(const pose of ['greeting','pointing','explaining','cheering']){
    const {arm}=mascotRig(pose);
    assert.ok(arm.cut.startsWith('M')&&arm.cut.endsWith('Z'));
    assert.ok(arm.pivot.every(value=>value>0&&value<180));
  }
  assert.ok(mascotRig('explaining').mouth);
  assert.equal(mascotRig('ready').mouth,null);
  assert.equal(mascotRig('constructor'),mascotRig('ready'));
});

test('reduced motion leaves the original expression without animated overlays',async()=>{
  const css=await readFile(new URL('../src/modules/support.css',import.meta.url),'utf8');
  assert.match(css,/support-mascot-eyelids,.support-mascot-mouth-live\{opacity:0\}/);
  assert.match(css,/prefers-reduced-motion:reduce\)\{\.support-mascot-art \*\{animation:none!important\}\}/);
  assert.match(css,/support-mascot-hand\{animation:support-mascot-wrist/);
  assert.match(css,/support-mascot-jaw\{animation:support-mascot-syllables/);
});
