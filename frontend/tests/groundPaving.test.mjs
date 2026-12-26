import test from 'node:test';
import assert from 'node:assert/strict';
import {groundGravel,groundPavingTones,groundSlabJoints} from '../src/groundPaving.ts';

const points=d=>[...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(m=>[+m[1],+m[2]]);
// Cell-local diamond with tips at (±40,0) and (0,±20).
const inside=([x,y])=>Math.abs(x)/40+Math.abs(y)/20<=1+1e-9;

test('paving joints and slabs never paint outside their own tile',()=>{
 assert.equal(points(groundSlabJoints).length,12,'three joints per axis');
 for(let y=0;y<12;y++)for(let x=0;x<18;x++){
  const {light,dark}=groundPavingTones(x,y);
  for(const p of [...points(light),...points(dark),...points(groundSlabJoints)])
   assert.ok(inside(p),`paving point ${p} escapes tile ${x},${y}`);
  for(const g of groundGravel(x,y))assert.ok(inside(g.p),`gravel escapes ${x},${y}`);
 }
});

test('paving is deterministic per cell yet varies across the colony',()=>{
 assert.deepEqual(groundPavingTones(3,4),groundPavingTones(3,4));
 assert.deepEqual(groundGravel(12,9),groundGravel(12,9));
 const patterns=new Set();
 for(let y=0;y<8;y++)for(let x=0;x<9;x++)patterns.add(JSON.stringify(groundPavingTones(x,y)));
 assert.ok(patterns.size>30,'tone variation should not repeat as a visible checkerboard');
});
