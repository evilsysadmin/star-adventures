import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GROUND_STANCES,groundStance,groundNotice,groundNoticeCells,groundContacts} from '../src/groundCombat.mjs';
import {groundStanceBeats,groundStanceWalk} from '../src/groundStance.mjs';
import {groundPatrolWorld} from '../src/groundPatrol.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const aegis=world.scenes.surface.hostiles.find(hostile=>hostile.id==='aegis');
const cells=(stance,gear=[])=>groundNoticeCells(world,aegis,gear,stance).map(({x,y})=>x+','+y);
const notice=(x,y,stance)=>groundNotice(world,aegis,{x,y,...(stance?{stance}:{})});
// West to east through the only corridor, past Aegis's post at 11,3.
const corridor=[[3,3],[4,3],[5,3],[6,3],[7,3],[7,4],[8,4],[9,4],[10,4],[10,5]].map(([x,y])=>({x,y}));
const cross=(beat,stance,extra={})=>groundStanceWalk(world,[{officerId:'venn',path:corridor}],{beat,stance,...extra});

test('postures trade pace for noise and silhouette',()=>{
  assert.deepEqual(Object.keys(GROUND_STANCES),['walk','run','crawl']);
  assert.deepEqual(GROUND_STANCES.walk,{cellsPerBeat:4,hearing:1,sight:3});
  assert.ok(Object.isFrozen(GROUND_STANCES.run));
  for(const stance of ['jog','',null,'toString'])assert.throws(()=>groundStance(stance),/Invalid stance/);
  // Walking keeps the original rule: an officer without a posture walks.
  assert.deepEqual(cells('walk'),groundNoticeCells(world,aegis).map(({x,y})=>x+','+y));
  assert.equal(notice(9,4),'seen');
  assert.equal(notice(9,4,'walk'),'seen');
  // Running carries three cells, round corners and behind the contact.
  assert.equal(notice(11,5,'walk'),null);
  assert.equal(notice(11,5,'run'),'heard');
  assert.equal(notice(13,4,'run'),'heard');
  // Crouched, nobody hears the officer even beside it, and it is seen at two.
  assert.equal(notice(11,4,'walk'),'heard');
  assert.equal(notice(11,4,'crawl'),null);
  assert.equal(notice(9,4,'crawl'),null);
  assert.equal(notice(10,4,'crawl'),'seen');
  assert.deepEqual(cells('crawl'),['10,2','9,3','10,3','10,4']);
  assert.ok(cells('run').length>cells('walk').length);
  // The jammer still blinds sight on top of the posture.
  assert.deepEqual(cells('crawl',['sensor-jammer']),['10,3']);
  assert.throws(()=>groundNoticeCells(world,aegis,[],'jog'),/Invalid stance/);
  assert.throws(()=>groundContacts(world,[{id:'venn',x:9,y:4,stance:'jog'}]),/Invalid stance/);
});

test('an order takes the beats its longest walk needs in that posture',()=>{
  assert.deepEqual([0,1,4,5,8,9].map(n=>groundStanceBeats(n)),[1,1,1,2,2,3]);
  assert.deepEqual([0,8,9,16].map(n=>groundStanceBeats(n,'run')),[1,1,2,2]);
  assert.deepEqual([1,2,3,9].map(n=>groundStanceBeats(n,'crawl')),[1,1,2,5]);
  for(const cells of [-1,1.5,'4',null])assert.throws(()=>groundStanceBeats(cells),/Invalid walk length/);
  assert.throws(()=>groundStanceBeats(4,'jog'),/Invalid stance/);
});

test('the patrols keep walking while the team crosses the map',()=>{
  // Walking, the corridor is reached in the second beat: from beats 0-2 Aegis
  // is still at its post then, and the walk stops at 9,4 in that later beat.
  assert.deepEqual(cross(0,'walk'),{contact:{step:7,beat:1,stops:[{officerId:'venn',x:9,y:4}],combat:true,alerts:[]},beats:2});
  assert.deepEqual(cross(2,'walk').contact.beat,3);
  // Set out in beat 3 or 4 and the team is through while it walks its round.
  assert.deepEqual(cross(3,'walk'),{contact:null,beats:3});
  assert.deepEqual(cross(4,'walk'),{contact:null,beats:3});
  assert.equal(cross(5,'walk').contact.beat,6);
  // Running is fast but loud: on its round Aegis hears the team at 10,4,
  // which alerts it rather than starting a fight.
  assert.deepEqual(cross(4,'run'),{contact:{step:8,beat:4,stops:[{officerId:'venn',x:10,y:4}],combat:false,
    alerts:[{hostile:'aegis',beat:4,x:10,y:4}]},beats:1});
  assert.deepEqual(cross(5,'run'),{contact:null,beats:2});
  // Crouched, the team slips under its cone at the post, slowly.
  assert.deepEqual(cross(1,'crawl'),{contact:null,beats:5});
  assert.deepEqual(cross(0,'crawl'),{contact:{step:8,beat:3,stops:[{officerId:'venn',x:10,y:4}],combat:true,alerts:[]},beats:4});
  // The same input always gives the same answer.
  assert.deepEqual(cross(3,'walk'),cross(3,'walk'));
});

test('walkers stop together, and the officers left standing are watched too',()=>{
  const walks=[{officerId:'venn',path:corridor},
    {officerId:'dorn',path:[{x:4,y:4},{x:3,y:4}]}];
  const halt=groundStanceWalk(world,walks,{beat:0});
  assert.deepEqual(halt.contact.stops,[{officerId:'venn',x:9,y:4},{officerId:'dorn',x:3,y:4}]);
  // Mira waits at 11,4, beside the post: only a crouched team goes unheard.
  const short=[{officerId:'venn',path:[{x:4,y:5},{x:4,y:4}]}];
  const mira=[{id:'mira',x:11,y:4}];
  assert.deepEqual(groundStanceWalk(world,short,{beat:0,others:mira}),
    {contact:{step:1,beat:0,stops:[{officerId:'venn',x:4,y:4}],combat:false,
      alerts:[{hostile:'aegis',beat:0,x:11,y:4}]},beats:1});
  assert.deepEqual(groundStanceWalk(world,short,{beat:0,others:mira,stance:'crawl'}),{contact:null,beats:1});
  // The jammer keeps the corridor unseen; hearing still reaches one cell.
  assert.equal(cross(0,'walk',{gear:['sensor-jammer']}).contact,null);
  // Reaching the beat limit holds the patrols at their last beat.
  assert.equal(groundStanceWalk(world,short,{beat:100000}).contact,null);
  assert.equal(groundPatrolWorld(world,100000).scenes.surface.hostiles.length,2);
});

test('a malformed order is refused before any beat passes',()=>{
  const ok=[{officerId:'venn',path:[{x:4,y:5}]}];
  for(const walks of [null,{},[null],[{officerId:1,path:[{x:1,y:1}]}],[{officerId:'venn',path:[]}],
    [{officerId:'venn',path:[{x:1.5,y:1}]}]])
    assert.throws(()=>groundStanceWalk(world,walks),/Invalid walks/);
  for(const others of [null,[{x:1,y:1}],[{id:'mira',x:'1',y:1}]])
    assert.throws(()=>groundStanceWalk(world,ok,{others}),/Invalid standing officers/);
  for(const beat of [-1,0.5,100001])
    assert.throws(()=>groundStanceWalk(world,ok,{beat}),/Invalid patrol beat/);
  assert.throws(()=>groundStanceWalk(world,ok,{stance:'jog'}),/Invalid stance/);
  // A walk of one cell, standing still, takes a beat like waiting.
  assert.deepEqual(groundStanceWalk(world,ok),{contact:null,beats:1});
});
