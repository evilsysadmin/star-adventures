import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GROUND_WATCH_BEATS,groundPatrolPose,groundPatrolWorld,groundPatrolNext} from '../src/groundPatrol.mjs';
import {groundAlarm,replayGroundCombat} from '../src/groundCombat.mjs';
import {groundStanceWalk} from '../src/groundStance.mjs';
import {validateWorld} from '../src/spatial.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const hostiles=world.scenes.surface.hostiles;
const aegis=hostiles.find(hostile=>hostile.id==='aegis');
// Running on its round, Aegis (at 11,2 facing north in beat 4) hears Venn at 10,4.
const heardAt104=[{hostile:'aegis',beat:4,x:10,y:4}];
const pose=(beat,alerts=heardAt104)=>{
  const {x,y,heading,alerted}=groundPatrolPose(hostiles,beat,alerts).find(h=>h.id==='aegis');
  return [x,y,heading].join()+(alerted?' alerted':'');
};
const alarm=(beat,x,y,alerts=heardAt104,stance)=>
  groundAlarm(groundPatrolWorld(world,beat,alerts),[{id:'venn',x,y,...(stance?{stance}:{})}]);

test('a contact that hears the team turns to the noise, watches, then resumes its round',()=>{
  assert.equal(GROUND_WATCH_BEATS,2);
  // In the beat it hears, it is alerted where it stands; for the next two it
  // holds there, turned towards 10,4; then it walks on from where it stopped.
  assert.deepEqual([3,4,5,6,7,8,9].map(beat=>pose(beat)),
    ['11,3,W','11,2,N alerted','11,2,S alerted','11,2,S alerted','11,1,W','11,2,S','11,3,W']);
  // Without the alert the same beats are its plain round.
  assert.deepEqual([4,5,6,7].map(beat=>pose(beat,[])),['11,2,N','11,1,W','11,2,S','11,3,W']);
  // Velo is not concerned, and the next-pose hint follows the alert.
  assert.equal(groundPatrolPose(hostiles,5,heardAt104).find(h=>h.id==='veil').heading,
    groundPatrolPose(hostiles,5).find(h=>h.id==='veil').heading);
  assert.deepEqual(groundPatrolNext(aegis,4,heardAt104),{x:11,y:2,heading:'S'});
  assert.deepEqual(groundPatrolNext(aegis,6,heardAt104),{x:11,y:1,heading:'W'});
  // A posed world with alerts is still a valid world.
  for(const beat of [4,5,7])assert.doesNotThrow(()=>validateWorld(groundPatrolWorld(world,beat,heardAt104)));
  // A contact that never patrols also turns, and then faces its post again.
  const sentry=[{id:'sentry',label:'Sentry',x:5,y:5,heading:'N'}];
  const sentryHeard=[{hostile:'sentry',beat:0,x:7,y:5}];
  assert.deepEqual([0,1,2,3].map(beat=>groundPatrolPose(sentry,beat,sentryHeard)[0].heading),['N','E','E','N']);
  assert.equal(groundPatrolNext(sentry[0],0),null);
});

test('seen, or heard again while alerted, is combat; heard alone only alerts',()=>{
  // Unalerted, Aegis only hears Venn beside it: that is an alert, not a fight.
  assert.deepEqual(alarm(4,11,3,[]),{combat:false,heard:[{hostile:'aegis',officer:'venn',x:11,y:3}]});
  // In the beat it heard, a second noise is combat.
  assert.deepEqual(alarm(4,11,3),{combat:true,heard:[]});
  // Turned to the noise, it sees whoever stayed at 10,4 ...
  assert.deepEqual(alarm(5,10,4),{combat:true,heard:[]});
  assert.deepEqual(alarm(5,10,4,[]),{combat:false,heard:[]});
  // ... but not an officer who stepped south out of its cone.
  assert.deepEqual(alarm(5,10,5),{combat:false,heard:[]});
  // Once it walks on, the corridor is quiet again.
  assert.deepEqual(alarm(7,10,4),{combat:false,heard:[]});
  // One alert per contact, at the first officer it heard.
  const two=groundAlarm(groundPatrolWorld(world,0),[{id:'venn',x:11,y:4},{id:'dorn',x:11,y:2,stance:'run'}]);
  assert.deepEqual(two,{combat:false,heard:[{hostile:'aegis',officer:'venn',x:11,y:4}]});
  // A fallen contact neither sees nor hears.
  const fallen={...world,scenes:{...world.scenes,surface:{...world.scenes.surface,
    hostiles:groundPatrolPose(hostiles,0).map(h=>h.id==='aegis'?{...h,hp:0}:h)}}};
  assert.deepEqual(groundAlarm(fallen,[{id:'venn',x:9,y:4}]),{combat:false,heard:[]});
});

test('a heard walk stops and gives the team one beat to get out of sight',()=>{
  const run=[{x:7,y:4},{x:8,y:4},{x:9,y:4},{x:10,y:4},{x:11,y:4},{x:12,y:4}];
  const heard=groundStanceWalk(world,[{officerId:'venn',path:run}],{beat:4,stance:'run'});
  assert.deepEqual(heard,{contact:{step:3,beat:4,stops:[{officerId:'venn',x:10,y:4}],combat:false,
    alerts:heardAt104},beats:1});
  // Crawling on from there in the same beat goes unheard and out of its cone.
  const away=[{officerId:'venn',path:[{x:10,y:4},{x:10,y:5},{x:10,y:6}]}];
  assert.deepEqual(groundStanceWalk(world,away,{beat:4,stance:'crawl',alerts:heardAt104}),{contact:null,beats:1});
  // Running on past it, it hears the team again: now it is a fight.
  const on=[{officerId:'venn',path:[{x:10,y:4},{x:11,y:4},{x:12,y:4}]}];
  assert.deepEqual(groundStanceWalk(world,on,{beat:4,stance:'run',alerts:heardAt104}).contact,
    {step:1,beat:4,stops:[{officerId:'venn',x:11,y:4}],combat:true,alerts:[]});
  // Without the alert the same run would only alert it.
  assert.equal(groundStanceWalk(world,on,{beat:4,stance:'run'}).contact.combat,false);
});

test('combat replays where the alerted contacts stood',()=>{
  const officers=[{id:'venn',x:10,y:4},{id:'dorn',x:4,y:4},{id:'mira',x:5,y:5}];
  const turned=replayGroundCombat(world,officers,[],[],5,heardAt104).hostiles.find(h=>h.id==='aegis');
  assert.deepEqual([turned.x,turned.y,turned.heading],[11,2,'S']);
  assert.equal('alerted' in turned,false);
  const plain=replayGroundCombat(world,officers,[],[],5).hostiles.find(h=>h.id==='aegis');
  assert.deepEqual([plain.x,plain.y,plain.heading],[11,1,'W']);
});

test('malformed alerts are refused',()=>{
  const bad=[null,{},[null],[{hostile:'aegis',beat:-1,x:1,y:1}],[{hostile:1,beat:0,x:1,y:1}],
    [{hostile:'aegis',beat:0,x:1.5,y:1}],[{hostile:'aegis',beat:100001,x:1,y:1}],
    // Alerted again while still watching: that was combat, never a second alert.
    [{hostile:'aegis',beat:4,x:10,y:4},{hostile:'aegis',beat:6,x:10,y:4}],
    [{hostile:'aegis',beat:9,x:10,y:4},{hostile:'aegis',beat:4,x:10,y:4}],
    Array.from({length:257},(_,i)=>({hostile:'h'+i,beat:0,x:1,y:1}))];
  for(const alerts of bad){
    assert.throws(()=>groundPatrolWorld(world,5,alerts),/Invalid alerts/);
    assert.throws(()=>groundStanceWalk(world,[{officerId:'venn',path:[{x:4,y:5}]}],{alerts}),/Invalid alerts/);
  }
  // A later alert, once it has walked on, is fine.
  assert.doesNotThrow(()=>groundPatrolWorld(world,9,[...heardAt104,{hostile:'aegis',beat:7,x:10,y:2}]));
});

test('a perimeter proof carries the alerts that posed its encounter',async()=>{
  const {perimeterEncounterOutcome}=await import('../src/perimeterOutcome.mjs');
  const start=[{id:'venn',x:11,y:4},{id:'dorn',x:4,y:4},{id:'mira',x:5,y:5}];
  const record={version:1,start,journal:[],resolved:'truce',beat:6,alerts:[{hostile:'aegis',beat:5,x:11,y:4}]};
  // Accepted as a record, replayed with the alert: an open fight is no truce.
  assert.throws(()=>perimeterEncounterOutcome(world,record),/does not match/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...record,alerts:{}}),/Invalid perimeter record/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...record,alerts:[{hostile:'aegis'}]}),/Invalid alerts/);
});
