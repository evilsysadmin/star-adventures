import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groundPatrolPose,groundPatrolWorld,groundPatrolNext} from '../src/groundPatrol.mjs';
import {groundContacts,startGroundCombat,replayGroundCombat,combatFire} from '../src/groundCombat.mjs';
import {validateWorld} from '../src/spatial.mjs';
import {perimeterEncounterOutcome} from '../src/perimeterOutcome.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const pose=(beat,id)=>{const {x,y,heading}=groundPatrolPose(world.scenes.surface.hostiles,beat).find(h=>h.id===id);return [x,y,heading].join();};
const spotted=(beat,x,y)=>groundContacts(groundPatrolWorld(world,beat),[{id:'venn',x,y}]).length>0;

test('K-47 contacts walk deterministic patrol cycles from their authored poses',()=>{
  // Each holds its post for four beats, then walks a short round.
  assert.deepEqual([0,1,2,3,4,5,6,7].map(beat=>pose(beat,'aegis')),
    ['11,3,W','11,3,W','11,3,W','11,3,W','11,2,N','11,1,W','11,2,S','11,3,W']);
  assert.deepEqual([0,4,5,6].map(beat=>pose(beat,'veil')),['14,8,N','15,8,E','16,8,N','15,8,W']);
  assert.equal(pose(7004,'veil'),pose(4,'veil'));
  assert.strictEqual(groundPatrolWorld(world,0).scenes.surface.hostiles[0].x,11);
  assert.deepEqual(groundPatrolNext(world.scenes.surface.hostiles[0],3),{x:11,y:2,heading:'N'});
  assert.deepEqual(groundPatrolNext(world.scenes.surface.hostiles[0],6),{x:11,y:3,heading:'W'});
  for(const beat of [-1,1.5,'2',Number.MAX_SAFE_INTEGER])
    assert.throws(()=>groundPatrolWorld(world,beat),/Invalid patrol beat/);
  // Every posed world is a valid world of standing contacts.
  for(let beat=0;beat<7;beat++){
    const posed=groundPatrolWorld(world,beat);
    assert.doesNotThrow(()=>validateWorld(posed),'beat '+beat);
    assert.ok(posed.scenes.surface.hostiles.every(hostile=>!('patrol' in hostile)));
  }
  // The authored world itself is never changed.
  assert.equal(world.scenes.surface.hostiles[0].heading,'W');
});

test('Aegis leaves the corridor unwatched for two beats of its round',()=>{
  // Beats 0-3: at its post it faces the corridor from the landing.
  for(const beat of [0,1,2,3])assert.equal(spotted(beat,9,4),true);
  // Beats 4-5: it walks north, and the corridor and the way east are open.
  for(const beat of [4,5])for(const [x,y] of [[9,4],[10,4],[12,4]])
    assert.equal(spotted(beat,x,y),false,x+','+y+' at '+beat);
  // Beat 6: coming back south it watches the corridor again.
  assert.equal(spotted(6,10,4),true);
});

test('an encounter replays from the patrol beat where contact was made',()=>{
  const team=[{id:'venn',x:10,y:3},{id:'dorn',x:8,y:4},{id:'mira',x:7,y:4}];
  const atRound=startGroundCombat(groundPatrolWorld(world,4),team);
  assert.deepEqual(atRound.hostiles.map(h=>[h.id,h.x,h.y,h.heading].join()),['aegis,11,2,N','veil,15,8,E']);
  const journal=[{type:'fire',officer:'venn',hostile:'aegis'}];
  assert.deepEqual(replayGroundCombat(world,team,journal,[],4),combatFire(world,atRound,'venn','aegis'));
  // Old records have no beat: they replay from the authored poses.
  assert.equal(replayGroundCombat(world,team,[]).hostiles[0].y,3);
  // A resolved proof keeps its beat: Dorn may stand on Aegis's post only
  // because Aegis had walked north when contact was made.
  const truce={version:1,resolved:'truce',beat:4,start:[{id:'dorn',x:11,y:3},{id:'venn',x:9,y:4}],
    journal:[{type:'parley',officer:'dorn'}]};
  assert.equal(perimeterEncounterOutcome(world,truce),'truce');
  assert.throws(()=>perimeterEncounterOutcome(world,{...truce,beat:0}),/placement/);
});

test('patrols are validated as content',()=>{
  const withPatrol=patrol=>{const copy=structuredClone(world);copy.scenes.surface.hostiles[0].patrol=patrol;return copy;};
  const start={x:11,y:3,heading:'W'};
  assert.doesNotThrow(()=>validateWorld(world));
  for(const bad of [
    [start],                                        // nothing to cycle through
    [start,{x:11,y:1,heading:'N'}],                 // two cells in one beat
    [{x:11,y:2,heading:'N'},start],                 // does not start at its post
    [start,{x:10,y:3,heading:'Q'}],                 // no such heading
    [start,{x:12,y:3,heading:'E'}],                 // into a wall
    [start,{x:11,y:2,heading:'N',run:true}],         // unknown field
  ])assert.throws(()=>validateWorld(withPatrol(bad)),/patrol/i);
  // Two contacts may never stand on the same cell at the same beat.
  const clash=structuredClone(world);
  clash.scenes.surface.hostiles[1]={...clash.scenes.surface.hostiles[1],x:11,y:5,heading:'N',
    patrol:[{x:11,y:5,heading:'N'},{x:11,y:4,heading:'N'},{x:11,y:5,heading:'S'},{x:11,y:5,heading:'N'}]};
  clash.scenes.surface.hostiles[0].patrol=[start,{x:11,y:4,heading:'S'},{x:11,y:3,heading:'W'},{x:11,y:3,heading:'W'}];
  assert.throws(()=>validateWorld(clash),/collide/);
});

test('a walk stops at the first step where a walker is noticed',async()=>{
  const {groundWalkContact}=await import('../src/groundCombat.mjs');
  const corridor=[{x:7,y:3},{x:7,y:4},{x:8,y:4},{x:9,y:4},{x:10,y:4}];
  // At its post Aegis watches 9,4: Venn stops there, not at 10,4.
  assert.deepEqual(groundWalkContact(world,[{officerId:'venn',path:corridor}]),
    {step:3,stops:[{officerId:'venn',x:9,y:4}]});
  // On its round the corridor is open, and the whole walk goes through.
  assert.equal(groundWalkContact(groundPatrolWorld(world,4),[{officerId:'venn',path:corridor}]),null);
  // Walkers advance together: Dorn, one cell behind, stops where he is then.
  const behind=[{x:6,y:3},...corridor.slice(0,4)];
  assert.deepEqual(groundWalkContact(world,[{officerId:'venn',path:corridor},{officerId:'dorn',path:behind}]),
    {step:3,stops:[{officerId:'venn',x:9,y:4},{officerId:'dorn',x:8,y:4}]});
  // The jammer blinds the cone: only hearing can stop the walk then.
  assert.equal(groundWalkContact(world,[{officerId:'venn',path:corridor}],['sensor-jammer']),null);
  assert.throws(()=>groundWalkContact(world,[{officerId:'venn',path:[]}]),/Invalid walks/);
});
