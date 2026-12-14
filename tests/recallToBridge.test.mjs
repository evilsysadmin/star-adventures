import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recallToBridge} from '../src/recallToBridge.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const surface={version:1,area:'surface',...world.scenes.surface.spawn,pending:null};

test('the ship recalls the team from the surface to the bridge spawn',()=>{
 const before=JSON.stringify(surface);
 assert.deepEqual(recallToBridge(world,surface),{version:1,area:'bridge',...world.scenes.bridge.spawn,pending:null});
 assert.equal(JSON.stringify(surface),before);
});

test('recall is refused aboard, during another transport or without an authored return',()=>{
 assert.throws(()=>recallToBridge(world,{version:1,area:'bridge',...world.scenes.bridge.spawn,pending:null}),/unavailable/);
 assert.throws(()=>recallToBridge(world,{...surface,pending:{id:'beam-out',to:'bridge'}}),/unavailable/);
 const sealed=structuredClone(world);
 sealed.scenes.surface.objects=sealed.scenes.surface.objects.filter(o=>o.id!=='beam-out');
 assert.throws(()=>recallToBridge(sealed,surface),/unavailable/);
});
