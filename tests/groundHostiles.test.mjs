import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateWorld, applyExploration, blockingTiles} from '../src/spatial.mjs';
import {startAwayTeam} from '../src/awayTeam.mjs';
import {planGroundSquadRoute, reachableGroundSquadCells} from '../src/groundSquadRoute.mjs';
import {startGroundSquadPositions, orderGroundOfficerMove} from '../src/groundSquadPositions.mjs';
import {orderGroundFormation} from '../src/groundSquadFormation.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const scene=world.scenes.surface;
const spawn={version:1,area:'surface',...scene.spawn,pending:null};
const away=startAwayTeam();
const key=p=>p.x+','+p.y;

test('the shipped landing has two authored hostile contacts on real floor',()=>{
  assert.equal(validateWorld(world),true);
  assert.deepEqual(scene.hostiles.map(h=>h.id),['aegis','veil']);
  const blocked=new Set(blockingTiles(scene).map(key));
  for(const hostile of scene.hostiles){
    assert.ok(blocked.has(key(hostile)),'hostile cell is a blocking tile');
    assert.ok(!scene.walls.some(w=>key(w)===key(hostile)));
  }
});

test('hostile cells can never be a destination nor be walked through',()=>{
  const reachable=new Set(reachableGroundSquadCells(world,spawn));
  for(const hostile of scene.hostiles){
    assert.equal(planGroundSquadRoute(world,spawn,hostile),null,'whole squad cannot target '+key(hostile));
    assert.ok(!reachable.has(key(hostile)));
    const snapshot=startGroundSquadPositions(world,spawn,away);
    assert.throws(()=>orderGroundOfficerMove(world,away,snapshot,'dorn',hostile));
    assert.throws(()=>orderGroundFormation(world,away,snapshot,['venn','dorn'],hostile));
  }
  // The legacy anchor also stops in front of a contact instead of stepping in.
  const aegis=scene.hostiles[0];
  const beside={version:1,area:'surface',x:aegis.x-1,y:aegis.y,heading:'E',pending:null};
  assert.equal(applyExploration(world,beside,{type:'forward'}).event.type,'blocked');
});

test('invalid hostile data is rejected (wall, duplicate id, bad heading)',()=>{
  const bad=mutate=>{const copy=structuredClone(world);mutate(copy.scenes.surface.hostiles,copy.scenes.surface);return copy;};
  assert.throws(()=>validateWorld(bad((h,s)=>{h[0].x=s.walls[0].x;h[0].y=s.walls[0].y;})));
  assert.throws(()=>validateWorld(bad(h=>{h[1].id=h[0].id;})));
  assert.throws(()=>validateWorld(bad(h=>{h[0].heading='NE';})));
  assert.throws(()=>validateWorld(bad(h=>{h[0].x=scene.spawn.x;h[0].y=scene.spawn.y;})));
});
