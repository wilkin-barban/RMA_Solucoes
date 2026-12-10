import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mascotPose} from '../src/modules/support-mascot-art.mjs';

test('each illustrated gesture addresses its own atlas cell', async()=>{
  const forms = [
    ['listening',undefined,'greeting','0% 0%'], ['idle',undefined,'ready','50% 0%'],
    ['thinking',undefined,'thinking','100% 0%'], ['pointing','right','pointing','0% 50%'],
    ['notice',undefined,'notice','50% 50%'], ['success',undefined,'cheering','100% 50%'],
    ['answer',undefined,'explaining','0% 100%'], ['error',undefined,'concerned','50% 100%'],
    ['pleased',undefined,'pleased','100% 100%']
  ];
  for(const [mode,direction,pose,position] of forms)assert.deepEqual(mascotPose(mode,direction),{pose,position,mirror:false,direction});
  const atlas=await readFile(new URL('../src/modules/assets/rma-mascot.webp',import.meta.url));
  assert.equal(atlas.toString('ascii',8,12),'WEBP');
  assert.equal(atlas.toString('ascii',12,16),'VP8X');
  assert.ok(atlas[20]&16,'transparent atlas');
  assert.equal(atlas.readUIntLE(24,3)+1,540);
  assert.equal(atlas.readUIntLE(27,3)+1,540);
  assert.ok(atlas.length<100_000);
});

test('guide points without rotating the face or trusting an unknown direction',()=>{
  assert.equal(mascotPose('pointing','left').mirror,true);
  assert.equal(mascotPose('pointing','right').mirror,false);
  for(const direction of ['up','down']){
    assert.deepEqual(mascotPose('pointing',direction),{pose:'explaining',position:'0% 100%',mirror:false,direction});
  }
  assert.deepEqual(mascotPose('pointing','unknown'),mascotPose('idle'));
  assert.deepEqual(mascotPose('constructor'),mascotPose('idle'));
});
