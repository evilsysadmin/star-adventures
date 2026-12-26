import test from 'node:test';
import assert from 'node:assert/strict';
import {groundSurfaceFrame} from '../src/groundSurfaceFrame.ts';

test('18×12 overview contains every authored tile tip and covers no fake input region',()=>{
 const frame=groundSurfaceFrame(18,12);
 assert.deepEqual(frame,{left:-72,top:0,width:1280,height:640});
 const project=(x,y)=>({x:440+(x-y)*40,y:52+(x+y)*20});
 for(let y=0;y<12;y++)for(let x=0;x<18;x++){
   const p=project(x,y);
   assert.ok(p.x-40>=frame.left&&p.x+40<=frame.left+frame.width,
     'tile x outside frame '+x+','+y);
   assert.ok(p.y-20>=frame.top&&p.y+20<=frame.top+frame.height,
     'tile y outside frame '+x+','+y);
 }
});
test('invalid surface sizes fail rather than creating impossible camera frames',()=>{
 for(const [w,h] of [[0,5],[18,0],[1,1],[101,10],[18,1],[10.5,12],[18,Infinity]])
  assert.throws(()=>groundSurfaceFrame(w,h),RangeError);
});

test('Away Team-style follow camera is distant but never becomes the full overview',async()=>{
 const {groundFollowCameraHeight,GROUND_FULL_SURFACE_HEIGHT}=await import('../src/groundSurfaceFrame.ts');
 assert.equal(GROUND_FULL_SURFACE_HEIGHT,groundSurfaceFrame(18,12).height);
 // Real desktop board heights: short laptop, 1280×850, 1920×926 and 4K-ish.
 const heights=[480,700,760,860,1400].map(h=>groundFollowCameraHeight(h,'desktop'));
 assert.deepEqual(heights,[500,500,524,580,580]);
 for(const h of heights){
  assert.ok(h>=500,'follow camera stays far enough back');
  assert.ok(h<GROUND_FULL_SURFACE_HEIGHT,'follow camera still pans');
 }
 assert.equal(groundFollowCameraHeight(760,'compact'),620);
 assert.equal(groundFollowCameraHeight(760,'sector'),640);
 for(const bad of [0,-1,NaN,Infinity])
  assert.throws(()=>groundFollowCameraHeight(bad,'desktop'),RangeError);
});

test('officer nameplates sit just above the scaled art, not the old larger figure',async()=>{
 const {GROUND_OFFICER_ART_SCALE,GROUND_OFFICER_PLATES}=await import('../src/groundSurfaceFrame.ts');
 assert.ok(GROUND_OFFICER_ART_SCALE<.76);
 const artTop=9+(-72-9)*GROUND_OFFICER_ART_SCALE;
 assert.ok(GROUND_OFFICER_PLATES.art.plateY<artTop);
 assert.ok(GROUND_OFFICER_PLATES.art.plateY>artTop-6,'plate floats close to the head');
 assert.ok(GROUND_OFFICER_PLATES.proxy.plateY<GROUND_OFFICER_PLATES.proxy.bodyTop);
});
