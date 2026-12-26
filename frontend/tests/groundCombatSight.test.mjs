import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {combatSight, combatState} from '../src/groundCombatSession.ts';
import {groundVisionCells} from '../../src/groundFogOfWar.mjs';

const world=JSON.parse(readFileSync(new URL('../../content/scenes/meridian.json',import.meta.url),'utf8'));
const scene=world.scenes.surface;
// Venn has walked the service corridor and sighted Aegis (11:3).
const start=[{id:'venn',x:9,y:4},{id:'dorn',x:8,y:4},{id:'mira',x:7,y:4}];
const record=journal=>({version:1,start,journal,resolved:null});

test('combat sight follows the officers where the encounter moved them',()=>{
  const state=combatState(world,record([{type:'move',officer:'venn',x:11,y:6}]));
  const sight=combatSight(record([{type:'move',officer:'venn',x:11,y:6}]),state);
  assert.deepEqual(sight.now,[{x:11,y:6},{x:8,y:4},{x:7,y:4}]);
  // The trail holds the contact cells plus every step Venn actually walked.
  const walked=state.log.find(event=>event.type==='move').path;
  assert.deepEqual(sight.trail,[...start.map(({x,y})=>({x,y})),...walked]);
  assert.deepEqual(walked.at(-1),{x:11,y:6});
});

test('terrain seen before a combat move stays remembered after it',()=>{
  const moved=record([{type:'move',officer:'venn',x:11,y:6}]);
  const sight=combatSight(moved,combatState(world,moved));
  const now=groundVisionCells(scene,sight.now);
  const remembered=groundVisionCells(scene,sight.trail);
  const before=groundVisionCells(scene,start);
  // Something seen from the contact cells is out of sight after the move:
  // exactly the case that must turn grey, not black.
  const leftBehind=[...before].filter(cell=>!now.has(cell));
  assert.ok(leftBehind.length>0,'the move must leave some terrain out of sight');
  for(const cell of before)assert.ok(remembered.has(cell),cell+' forgotten');
  for(const cell of now)assert.ok(remembered.has(cell),cell+' in sight but not remembered');
});

test('a reload rebuilds the same sight from the journal',()=>{
  const journal=[{type:'move',officer:'venn',x:11,y:6},{type:'end-turn'}];
  const first=combatSight(record(journal),combatState(world,record(journal)));
  const again=combatSight(JSON.parse(JSON.stringify(record(journal))),
    combatState(world,JSON.parse(JSON.stringify(record(journal)))));
  assert.deepEqual(again,first);
});
