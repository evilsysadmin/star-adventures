import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  GROUND_COMBAT_RULES, startGroundCombat, combatMove, combatFire, combatShotPreview,
  combatParley, combatParleyPreview, combatTreat, combatEndTurn, replayGroundCombat,
  groundLineOfSight,
} from '../src/groundCombat.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
// Venn has walked the service corridor and sighted Aegis (11:3).
const corridor=[{id:'venn',x:9,y:4},{id:'dorn',x:8,y:4},{id:'mira',x:7,y:4}];
const unit=(state,id)=>[...state.officers,...state.hostiles].find(u=>u.id===id);

test('contact starts with the real squad positions, full health and orders',()=>{
  const state=startGroundCombat(world,corridor);
  assert.equal(state.phase,'squad');
  assert.equal(state.round,1);
  assert.deepEqual(state.officers.map(o=>[o.id,o.x,o.y,o.hp,o.ap]),
    [['venn',9,4,3,3],['dorn',8,4,3,3],['mira',7,4,3,3]]);
  assert.deepEqual(state.hostiles.map(h=>[h.id,h.x,h.y,h.hp]),[['aegis',11,3,2],['veil',14,8,2]]);
  assert.throws(()=>startGroundCombat(world,[{id:'venn',x:0,y:0}]),/placement/);
  assert.throws(()=>startGroundCombat(world,[{id:'venn',x:11,y:3}]),/placement/);
  assert.throws(()=>startGroundCombat(world,[{id:'nobody',x:9,y:4}]),/placement/);
});

test('sight is blocked by walls and stations, not by open floor',()=>{
  assert.equal(groundLineOfSight(world,{x:9,y:4},{x:11,y:3}),true);
  assert.equal(groundLineOfSight(world,{x:7,y:1},{x:9,y:1}),false,'wall 8:1 in between');
});

test('a move costs one order, respects range, terrain and units, and never mutates',()=>{
  const start=startGroundCombat(world,corridor);
  const moved=combatMove(world,start,'venn',{x:10,y:4});
  assert.deepEqual([unit(moved,'venn').x,unit(moved,'venn').ap],[10,2]);
  assert.deepEqual([unit(start,'venn').x,unit(start,'venn').ap],[9,3],'original untouched');
  assert.throws(()=>combatMove(world,start,'venn',{x:12,y:3}),/unreachable/,'wall');
  assert.throws(()=>combatMove(world,start,'venn',{x:8,y:4}),/unreachable/,'teammate');
  assert.throws(()=>combatMove(world,start,'venn',{x:11,y:3}),/unreachable/,'hostile');
  assert.throws(()=>combatMove(world,start,'venn',{x:16,y:4}),/unreachable/,'7 steps > 5');
  let tired=start;
  for(let i=0;i<GROUND_COMBAT_RULES.actionsPerRound;i++)
    tired=combatMove(world,tired,'mira',{x:7,y:i%2?4:3});
  assert.throws(()=>combatMove(world,tired,'mira',{x:7,y:4}),/No orders/);
});

test('fire needs range and sight; the tactical officer hits harder',()=>{
  const start=startGroundCombat(world,corridor);
  assert.deepEqual(combatShotPreview(world,start,'venn','aegis'),{ok:true,damage:1,remainingHp:1});
  assert.deepEqual(combatShotPreview(world,start,'dorn','aegis'),{ok:true,damage:2,remainingHp:0});
  assert.deepEqual(combatShotPreview(world,start,'venn','veil'),{ok:false,reason:'out-of-range'});
  const shot=combatFire(world,start,'dorn','aegis');
  assert.equal(unit(shot,'aegis').hp,0);
  assert.equal(unit(shot,'dorn').ap,2);
  assert.equal(shot.phase,'squad','one contact still stands');
  assert.deepEqual(combatShotPreview(world,shot,'venn','aegis'),{ok:false,reason:'target-down'});
  // A downed contact no longer blocks its cell.
  assert.equal(unit(combatMove(world,shot,'venn',{x:11,y:3}),'venn').x,11);
});

test('ceasefire is a real alternative, only for a negotiator close to a contact',()=>{
  const start=startGroundCombat(world,corridor);
  assert.deepEqual(combatParleyPreview(world,start,'venn'),{ok:false,reason:'not-a-negotiator'});
  assert.deepEqual(combatParleyPreview(world,start,'dorn'),{ok:false,reason:'too-far'});
  // The corridor is one cell wide at x=8: Venn steps aside first.
  const close=combatMove(world,combatMove(world,start,'venn',{x:10,y:4}),'dorn',{x:10,y:3});
  assert.deepEqual(combatParleyPreview(world,close,'dorn'),{ok:true});
  const truce=combatParley(world,close,'dorn');
  assert.equal(truce.phase,'truce');
  assert.equal(truce.hostiles.every(h=>h.hp===2),true,'nobody was hurt');
  assert.throws(()=>combatFire(world,truce,'venn','aegis'),/not possible/);
});

test('enemy turn is deterministic: shoot in sight, otherwise close in',()=>{
  const start=startGroundCombat(world,corridor);
  const a=combatEndTurn(world,start), b=combatEndTurn(world,start);
  assert.deepEqual(a,b);
  assert.equal(a.round,2);
  const shots=a.log.filter(e=>e.type==='hostile-fire');
  assert.ok(shots.some(e=>e.hostile==='aegis'&&e.officer==='venn'),'Aegis shoots the nearest officer in sight');
  assert.equal(unit(a,'venn').hp,2);
  const veil=unit(a,'veil');
  assert.ok(Math.abs(veil.x-14)+Math.abs(veil.y-8)<=GROUND_COMBAT_RULES.hostileMove,'Velo moves at most 3 cells');
  assert.ok(a.officers.every(o=>o.ap===(o.hp>0?3:0)),'orders refresh');
});

test('the medic treats an adjacent wounded ally; others cannot',()=>{
  let state=combatEndTurn(world,startGroundCombat(world,corridor));
  assert.equal(unit(state,'venn').hp,2);
  assert.throws(()=>combatTreat(world,state,'dorn','venn'),/not a medic/);
  assert.throws(()=>combatTreat(world,state,'mira','venn'),/not adjacent/);
  // Beside Venn instead: the medic reaches her and treats her.
  state=combatEndTurn(world,startGroundCombat(world,[{id:'venn',x:9,y:4},{id:'dorn',x:8,y:4},{id:'mira',x:9,y:5}]));
  assert.equal(unit(state,'venn').hp,2);
  state=combatTreat(world,state,'mira','venn');
  assert.equal(unit(state,'venn').hp,3);
  assert.throws(()=>combatTreat(world,state,'mira','venn'),/unhurt/);
});

test('victory when every contact is down; defeat when the whole squad falls',()=>{
  const flank=[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}];
  let state=startGroundCombat(world,flank);
  state=combatFire(world,state,'dorn','veil');
  state=combatFire(world,state,'venn','aegis');
  state=combatFire(world,state,'venn','aegis');
  assert.equal(state.phase,'victory');
  assert.throws(()=>combatEndTurn(world,state),/not awaiting/);
  let lost=startGroundCombat(world,corridor);
  for(let round=0;round<60&&lost.phase==='squad';round++)lost=combatEndTurn(world,lost);
  assert.equal(lost.phase,'defeat');
  assert.ok(lost.officers.every(o=>o.hp===0));
});

test('the order journal replays to the identical state; bad journals fail closed',()=>{
  const journal=[
    {type:'move',officer:'venn',x:10,y:4},
    {type:'move',officer:'dorn',x:10,y:3},
    {type:'fire',officer:'venn',hostile:'aegis'},
    {type:'end-turn'},
    {type:'treat',officer:'mira',target:'mira'},
  ];
  let manual=startGroundCombat(world,corridor);
  manual=combatMove(world,manual,'venn',{x:10,y:4});
  manual=combatMove(world,manual,'dorn',{x:10,y:3});
  manual=combatFire(world,manual,'venn','aegis');
  manual=combatEndTurn(world,manual);
  const wounded=manual.officers.find(o=>o.hp<3);
  if(wounded?.id==='mira')manual=combatTreat(world,manual,'mira','mira');
  else journal.pop();
  assert.deepEqual(replayGroundCombat(world,corridor,journal),manual);
  assert.throws(()=>replayGroundCombat(world,corridor,[{type:'teleport'}]),/Unknown/);
  assert.throws(()=>replayGroundCombat(world,corridor,[{type:'move',officer:'venn',x:0,y:0}]));
});
