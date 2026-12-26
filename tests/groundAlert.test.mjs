import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GROUND_WATCH_BEATS,GROUND_INVESTIGATE_CELLS,groundPatrolPose,groundPatrolWorld,groundPatrolNext} from '../src/groundPatrol.mjs';
import {groundAlarm,replayGroundCombat} from '../src/groundCombat.mjs';
import {groundStanceWalk} from '../src/groundStance.mjs';
import {validateWorld} from '../src/spatial.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const hostiles=world.scenes.surface.hostiles;
const aegis=hostiles.find(hostile=>hostile.id==='aegis');
// Running on its round, Aegis (at 11,2 facing north in beat 4) hears Venn at 10,4.
const heardAt104=[{hostile:'aegis',beat:4,x:10,y:4}];
const pose=(beat,alerts=heardAt104)=>{
  const {x,y,heading,alerted}=groundPatrolWorld(world,beat,alerts).scenes.surface.hostiles.find(h=>h.id==='aegis');
  return [x,y,heading].join()+(alerted?' alerted':'');
};
const alarm=(beat,x,y,alerts=heardAt104,stance)=>
  groundAlarm(groundPatrolWorld(world,beat,alerts),[{id:'venn',x,y,...(stance?{stance}:{})}]);

test('a contact that hears the team walks to the noise, looks, and walks back to its round',()=>{
  assert.equal(GROUND_WATCH_BEATS,2);
  assert.equal(GROUND_INVESTIGATE_CELLS,6);
  // In the beat it hears, it is alerted where it stands. Then it walks the
  // shortest way round the wall to 11,4, beside the noise, facing its next
  // cell; looks at 10,4 for two more beats; walks back to 11,2 and goes on
  // with its round from where it stopped.
  assert.deepEqual([3,4,5,6,7,8,9,10,11,12].map(beat=>pose(beat)),
    ['11,3,W','11,2,N alerted','11,3,S alerted','11,4,W alerted','11,4,W alerted','11,4,W alerted',
      '11,3,N alerted','11,2,N alerted','11,1,W','11,2,S']);
  // Without the alert the same beats are its plain round.
  assert.deepEqual([4,5,6,7].map(beat=>pose(beat,[])),['11,2,N','11,1,W','11,2,S','11,3,W']);
  // Velo is not concerned, and the next-pose hint follows the walk.
  const posed=beat=>groundPatrolWorld(world,beat,heardAt104).scenes.surface.hostiles;
  assert.deepEqual(posed(6).find(h=>h.id==='veil'),groundPatrolWorld(world,6).scenes.surface.hostiles.find(h=>h.id==='veil'));
  assert.deepEqual(groundPatrolNext(aegis,4,heardAt104,world.scenes.surface),{x:11,y:3,heading:'S'});
  assert.deepEqual(groundPatrolNext(aegis,10,heardAt104,world.scenes.surface),{x:11,y:1,heading:'W'});
  // A posed world with alerts is still a valid world.
  for(let beat=4;beat<12;beat++)assert.doesNotThrow(()=>validateWorld(groundPatrolWorld(world,beat,heardAt104)),'beat '+beat);
  // Without terrain it cannot walk: it turns to the noise where it stands.
  assert.deepEqual([4,5,6,7].map(beat=>groundPatrolPose(hostiles,beat,heardAt104).find(h=>h.id==='aegis'))
    .map(({x,y,heading})=>[x,y,heading].join()),['11,2,N','11,2,S','11,2,S','11,1,W']);
  // Beside the noise already, it does not move: it turns and looks.
  assert.deepEqual([3,4,5,6].map(beat=>pose(beat,[{hostile:'aegis',beat:3,x:11,y:4}])),
    ['11,3,W alerted','11,3,S alerted','11,3,S alerted','11,2,N']);
  // Out of reach (a wall, or past the south wall), it turns where it stands.
  assert.deepEqual([1,2,3].map(beat=>pose(beat,[{hostile:'aegis',beat:0,x:17,y:0}])),
    ['11,3,E alerted','11,3,E alerted','11,3,W']);
  assert.deepEqual([1,2,3].map(beat=>pose(beat,[{hostile:'aegis',beat:0,x:2,y:8}])),
    ['11,3,W alerted','11,3,W alerted','11,3,W']);
  // Far off, it walks at most six cells, looks from there, and is twelve
  // beats away from its post in all.
  const far=[{hostile:'aegis',beat:0,x:5,y:5}];
  assert.deepEqual([6,7,8,9,14,15].map(beat=>pose(beat,far)),
    ['8,6,W alerted','8,6,W alerted','8,6,W alerted','9,6,N alerted','11,3,W alerted','11,3,W']);
  // A contact that never patrols also investigates, and then faces its post again.
  const sentry=[{id:'sentry',label:'Sentry',x:5,y:5,heading:'N'}];
  const sentryHeard=[{hostile:'sentry',beat:0,x:7,y:5}];
  const open={width:9,height:9,walls:[],objects:[]};
  assert.deepEqual([0,1,2,3,4,5].map(beat=>{const {x,y,heading}=groundPatrolPose(sentry,beat,sentryHeard,open)[0];
    return [x,y,heading].join();}),['5,5,N','6,5,E','6,5,E','6,5,E','5,5,N','5,5,N']);
  assert.equal(groundPatrolNext(sentry[0],0),null);
});

test('seen, or heard again while alerted, is combat; heard alone only alerts',()=>{
  // Unalerted, Aegis only hears Venn beside it: that is an alert, not a fight.
  assert.deepEqual(alarm(4,11,3,[]),{combat:false,heard:[{hostile:'aegis',officer:'venn',x:11,y:3}]});
  // In the beat it heard, a second noise is combat.
  assert.deepEqual(alarm(4,11,3),{combat:true,heard:[]});
  // Coming round the wall, it sees whoever stayed at 10,4 ...
  assert.deepEqual(alarm(5,10,4),{combat:true,heard:[]});
  assert.deepEqual(alarm(5,10,4,[]),{combat:false,heard:[]});
  // ... but not an officer who crawled off to 9,5, all the time it looks.
  for(let beat=5;beat<=12;beat++)assert.deepEqual(alarm(beat,9,5,heardAt104,'crawl'),{combat:false,heard:[]},'beat '+beat);
  // Back on its round, the corridor is quiet again.
  assert.deepEqual(alarm(11,10,4),{combat:false,heard:[]});
  // One alert per contact, at the first officer it heard.
  const two=groundAlarm(groundPatrolWorld(world,0),[{id:'venn',x:11,y:4},{id:'dorn',x:11,y:2,stance:'run'}]);
  assert.deepEqual(two,{combat:false,heard:[{hostile:'aegis',officer:'venn',x:11,y:4}]});
  // A fallen contact neither sees nor hears.
  const fallen={...world,scenes:{...world.scenes,surface:{...world.scenes.surface,
    hostiles:groundPatrolPose(hostiles,0).map(h=>h.id==='aegis'?{...h,hp:0}:h)}}};
  assert.deepEqual(groundAlarm(fallen,[{id:'venn',x:9,y:4}]),{combat:false,heard:[]});
});

test('a heard walk stops and gives the team one beat to get out of the way',()=>{
  const run=[{x:7,y:4},{x:8,y:4},{x:9,y:4},{x:10,y:4},{x:11,y:4},{x:12,y:4}];
  const heard=groundStanceWalk(world,[{officerId:'venn',path:run}],{beat:4,stance:'run'});
  assert.deepEqual(heard,{contact:{step:3,beat:4,stops:[{officerId:'venn',x:10,y:4}],combat:false,
    alerts:heardAt104},beats:1});
  // Crawling on from there in the same beat goes unheard and out of its way.
  const away=[{officerId:'venn',path:[{x:10,y:4},{x:9,y:4},{x:9,y:5}]}];
  assert.deepEqual(groundStanceWalk(world,away,{beat:4,stance:'crawl',alerts:heardAt104}),{contact:null,beats:1});
  // Running on past it, it hears the team again: now it is a fight.
  const on=[{officerId:'venn',path:[{x:10,y:4},{x:11,y:4},{x:12,y:4}]}];
  assert.deepEqual(groundStanceWalk(world,on,{beat:4,stance:'run',alerts:heardAt104}).contact,
    {step:1,beat:4,stops:[{officerId:'venn',x:11,y:4}],combat:true,alerts:[]});
  // Without the alert the same run would only alert it.
  assert.equal(groundStanceWalk(world,on,{beat:4,stance:'run'}).contact.combat,false);
});

test('a noise draws the contact off its post, and the corridor behind it opens',()=>{
  // Heard south of its post at 11,6 in beat 1, Aegis walks down to 11,5 and
  // looks south, its back to the corridor, until beat 5.
  const lure=[{hostile:'aegis',beat:1,x:11,y:6}];
  assert.deepEqual([2,3,5,6,7,8].map(beat=>pose(beat,lure)),
    ['11,4,S alerted','11,5,S alerted','11,5,S alerted','11,4,N alerted','11,3,W alerted','11,3,W']);
  // Crouched, Venn crosses east behind it from 8,4 to 13,4 in beat 3; with
  // Aegis at its post the same crossing is seen at 10,4.
  const corridor=[[8,4],[9,4],[10,4],[11,4],[12,4],[13,4]].map(([x,y])=>({x,y}));
  const cross=alerts=>groundStanceWalk(world,[{officerId:'venn',path:corridor}],{beat:3,stance:'crawl',alerts});
  assert.deepEqual(cross(lure),{contact:null,beats:3});
  assert.deepEqual(cross([]).contact,{step:2,beat:3,stops:[{officerId:'venn',x:10,y:4}],combat:true,alerts:[]});
});

test('combat replays where the alerted contacts stood',()=>{
  const officers=[{id:'venn',x:9,y:5},{id:'dorn',x:4,y:4},{id:'mira',x:5,y:5}];
  const walked=replayGroundCombat(world,officers,[],[],6,heardAt104).hostiles.find(h=>h.id==='aegis');
  assert.deepEqual([walked.x,walked.y,walked.heading],[11,4,'W']);
  assert.equal('alerted' in walked,false);
  const plain=replayGroundCombat(world,officers,[],[],6).hostiles.find(h=>h.id==='aegis');
  assert.deepEqual([plain.x,plain.y,plain.heading],[11,2,'S']);
});

test('malformed alerts are refused',()=>{
  const bad=[null,{},[null],[{hostile:'aegis',beat:-1,x:1,y:1}],[{hostile:1,beat:0,x:1,y:1}],
    [{hostile:'aegis',beat:0,x:1.5,y:1}],[{hostile:'aegis',beat:100001,x:1,y:1}],
    // Alerted again while still investigating: that was combat, never a second alert.
    [{hostile:'aegis',beat:4,x:10,y:4},{hostile:'aegis',beat:10,x:10,y:4}],
    [{hostile:'aegis',beat:9,x:10,y:4},{hostile:'aegis',beat:4,x:10,y:4}],
    Array.from({length:257},(_,i)=>({hostile:'h'+i,beat:0,x:1,y:1}))];
  for(const alerts of bad){
    assert.throws(()=>groundPatrolWorld(world,5,alerts),/Invalid alerts/);
    assert.throws(()=>groundStanceWalk(world,[{officerId:'venn',path:[{x:4,y:5}]}],{alerts}),/Invalid alerts/);
  }
  // A later alert, once it is back on its round, is fine.
  assert.doesNotThrow(()=>groundPatrolWorld(world,14,[...heardAt104,{hostile:'aegis',beat:11,x:10,y:2}]));
});

test('a perimeter proof carries the alerts that posed its encounter',async()=>{
  const {perimeterEncounterOutcome}=await import('../src/perimeterOutcome.mjs');
  const start=[{id:'venn',x:11,y:4},{id:'dorn',x:4,y:4},{id:'mira',x:5,y:5}];
  const record={version:1,start,journal:[],resolved:'truce',beat:7,alerts:[{hostile:'aegis',beat:5,x:11,y:4}]};
  // Accepted as a record, replayed with the alert: an open fight is no truce.
  assert.throws(()=>perimeterEncounterOutcome(world,record),/does not match/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...record,alerts:{}}),/Invalid perimeter record/);
  assert.throws(()=>perimeterEncounterOutcome(world,{...record,alerts:[{hostile:'aegis'}]}),/Invalid alerts/);
});
