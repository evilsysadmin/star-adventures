import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {perimeterEncounterOutcome} from '../src/perimeterOutcome.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const start=[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}];
const won={version:1,resolved:'victory',start,
  journal:[{type:'fire',officer:'dorn',hostile:'veil'},{type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}]};

test('a resolved map encounter settles the perimeter, and only a real one',()=>{
  assert.equal(perimeterEncounterOutcome(world,won),'victory');
  // Started at the beacon, far from both contacts: still the same encounter rules.
  const hailed=[{id:'venn',x:6,y:6},{id:'dorn',x:4,y:3},{id:'mira',x:7,y:6}];
  assert.throws(()=>perimeterEncounterOutcome(world,{version:1,resolved:'truce',start:hailed,journal:[]}),/does not match/);
  // A claimed result its journal does not reach, or an unfinished fight.
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,resolved:'truce'}),/does not match/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,journal:won.journal.slice(0,2)}),/does not match/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,resolved:null}),/not resolved/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,resolved:'defeat'}),/not resolved/);
  // Only the encounter itself: no extra keys, no other versions, no junk.
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,salvage:[]}),/Invalid perimeter record/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,version:2}),/Invalid perimeter record/);
  for(const junk of [null,[],'victory',{}])assert.throws(()=>perimeterEncounterOutcome(world,junk),/Invalid perimeter record/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...won,gear:['warp-core']}));
});
