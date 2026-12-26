import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  GROUND_COMBAT_RULES, startGroundCombat, combatMove, combatFire, combatShotPreview,
  combatParley, combatParleyPreview, combatTreat, combatEndTurn, replayGroundCombat,
  groundLineOfSight, groundCombatGear,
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

test('contacts see ahead in a cone and hear close by; a walk stops at its first contact cell',async()=>{
  const {groundContacts,groundNotice,groundNoticeCells,firstContactOnPath,GROUND_PERCEPTION:P}=await import('../src/groundCombat.mjs');
  assert.deepEqual(P,{sight:3,hearing:1});
  const aegis={id:'aegis',x:11,y:3,heading:'W'};
  // In front (Aegis faces west): seen up to three cells, inside the 90° cone.
  assert.equal(groundNotice(world,aegis,{x:9,y:4}),'seen');
  assert.equal(groundNotice(world,aegis,{x:8,y:3}),'seen');
  assert.equal(groundNotice(world,aegis,{x:7,y:4}),null,'beyond sight');
  // Behind or beside, only an adjacent officer is heard.
  assert.equal(groundNotice(world,aegis,{x:12,y:4}),null,'behind, two cells');
  assert.equal(groundNotice(world,aegis,{x:11,y:5}),null,'beside, two cells');
  assert.equal(groundNotice(world,aegis,{x:12,y:3}),'heard');
  assert.equal(groundNotice(world,aegis,{x:11,y:4}),'heard');
  // Facing is what matters: the same cell, the other way round.
  assert.equal(groundNotice(world,{...aegis,heading:'E'},{x:9,y:4}),null);
  assert.equal(groundNotice(world,{...aegis,heading:'E'},{x:12,y:4}),'seen');
  assert.ok(groundNoticeCells(world,aegis).some(cell=>cell.x===9&&cell.y===4));
  assert.ok(!groundNoticeCells(world,aegis).some(cell=>cell.x===11&&cell.y===3),'never its own cell');
  assert.deepEqual(groundContacts(world,[{id:'venn',x:7,y:4}]),[],'out of sight: no contact yet');
  assert.deepEqual(groundContacts(world,[{id:'venn',x:9,y:4}]),[{officer:'venn',hostile:'aegis'}]);
  const path=[{x:6,y:4},{x:7,y:4},{x:8,y:4},{x:9,y:4},{x:10,y:4}];
  assert.equal(firstContactOnPath(world,'venn',path),3);
  assert.equal(firstContactOnPath(world,'venn',path.slice(0,3)),-1);
  assert.deepEqual(groundContacts(world,[{id:'venn',x:10,y:4}],[{id:'aegis',x:11,y:3,hp:0}]),[],'downed contacts never engage');
});

test('move preview and reachable cells agree with the real move order',async()=>{
  const {combatMovePreview,combatReachable}=await import('../src/groundCombat.mjs');
  const start=startGroundCombat(world,corridor);
  const reach=new Set(combatReachable(world,start,'venn'));
  assert.ok(reach.has('10,4')&&!reach.has('12,3')&&!reach.has('11,3')&&!reach.has('8,4'));
  for(const cell of ['10,4','9,3','11,4','13,4','16,4','9,8']){
    const [x,y]=cell.split(',').map(Number);
    const preview=combatMovePreview(world,start,'venn',{x,y});
    assert.equal(preview.ok,reach.has(cell),cell);
    if(preview.ok)assert.equal(unit(combatMove(world,start,'venn',{x,y}),'venn').x,x);
    else assert.throws(()=>combatMove(world,start,'venn',{x,y}));
  }
  assert.deepEqual(combatMovePreview(world,combatEndTurn(world,start),'venn',{x:10,y:4}).ok,true);
});

test('after a resolved encounter the exploration area is clear',async()=>{
  const {groundWorldAfterCombat}=await import('../src/groundCombat.mjs');
  const {validateWorld}=await import('../src/spatial.mjs');
  let state=startGroundCombat(world,[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}]);
  state=combatFire(world,state,'dorn','veil');
  assert.throws(()=>groundWorldAfterCombat(world,state),/not resolved/);
  const truce=combatParley(world,combatMove(world,state,'dorn',{x:11,y:5}),'dorn');
  assert.equal(truce.phase,'truce');
  const afterTruce=groundWorldAfterCombat(world,truce);
  assert.deepEqual(afterTruce.scenes.surface.hostiles,[],'under a ceasefire the contacts withdraw');
  assert.equal(truce.hostiles.find(h=>h.id==='aegis').hp,2,'…unharmed: the outcome differs from a victory');
  assert.equal(validateWorld(afterTruce),true);
  state=combatFire(world,combatFire(world,state,'venn','aegis'),'venn','aegis');
  assert.equal(state.phase,'victory');
  const afterWin=groundWorldAfterCombat(world,state);
  assert.deepEqual(afterWin.scenes.surface.hostiles,[]);
  assert.equal(validateWorld(afterWin),true);
  assert.equal(world.scenes.surface.hostiles.length,2,'authored data untouched');
});

test('identified devices make a fight easier to avoid, and only for the encounter that carried them',async()=>{
  const {groundContacts,startGroundCombat,combatParley,combatParleyPreview,replayGroundCombat,combatFire}=await import('../src/groundCombat.mjs');
  // Jammer: sensors see one cell (passing two away goes unnoticed); ears still
  // hear an adjacent officer.
  const near=[{id:'venn',x:10,y:4}],beside=[{id:'venn',x:11,y:4}];
  assert.equal(groundContacts(world,near).length,1);
  assert.equal(groundContacts(world,near,undefined,['encrypted-comms']).length,1);
  assert.equal(groundContacts(world,near,undefined,['sensor-jammer']).length,0);
  assert.equal(groundContacts(world,beside,undefined,['sensor-jammer']).length,1);
  // Deciphered channel: distance stops mattering, negotiating skill does not.
  const start=[{id:'venn',x:10,y:4},{id:'dorn',x:2,y:4}];
  const plain=startGroundCombat(world,start),radio=startGroundCombat(world,start,['encrypted-comms']);
  assert.equal(Object.hasOwn(plain,'gear'),false,'existing encounters are unchanged');
  assert.deepEqual(combatParleyPreview(world,plain,'dorn'),{ok:false,reason:'too-far'});
  assert.deepEqual(combatParleyPreview(world,startGroundCombat(world,start,['sensor-jammer']),'dorn'),{ok:false,reason:'too-far'});
  assert.deepEqual(combatParleyPreview(world,radio,'dorn'),{ok:true,radio:true});
  assert.equal(combatParleyPreview(world,radio,'venn').reason,'not-a-negotiator');
  assert.deepEqual(combatFire(world,radio,'venn','aegis').hostiles,combatFire(world,plain,'venn','aegis').hostiles);
  const journal=[{type:'parley',officer:'dorn'}];
  assert.deepEqual(replayGroundCombat(world,start,journal,['encrypted-comms']),combatParley(world,radio,'dorn'));
  assert.throws(()=>replayGroundCombat(world,start,journal),/too-far/);
  for(const bad of [['invented'],['sensor-jammer','sensor-jammer'],'sensor-jammer',['toString'],null])
    assert.throws(()=>startGroundCombat(world,start,bad),/gear/);
  // Devices with no use in a fight stay out of the encounter record.
  assert.deepEqual(groundCombatGear(['access-datapad','encrypted-comms','sensor-jammer']),['encrypted-comms','sensor-jammer']);
  assert.deepEqual(groundCombatGear(['access-datapad']),[]);
  assert.deepEqual(startGroundCombat(world,start,groundCombatGear(['access-datapad'])),plain);
});
