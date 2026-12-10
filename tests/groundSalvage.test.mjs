import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groundSalvageCatalog} from '../src/groundSalvage.mjs';
import {startGroundCombat,combatFire,combatMove,combatLoot,groundLootPreview,
  groundRecoveredEquipment,replayGroundCombat,combatParley} from '../src/groundCombat.mjs';
const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const start=[{id:'venn',x:10,y:4},{id:'dorn',x:8,y:4},{id:'mira',x:7,y:4}];
const shot={type:'fire',officer:'dorn',hostile:'aegis'};
const move={type:'move',officer:'venn',x:11,y:4};
const item='k47:aegis:energy-cell';
const pick={type:'loot',officer:'venn',hostile:'aegis',item};
const state=()=>replayGroundCombat(world,start,[shot,move]);
test('authored faction loadouts have distinct stable immutable item instances',()=>{
  const a=groundSalvageCatalog('aegis'),v=groundSalvageCatalog('veil');
  assert.equal(a.length,3);assert.equal(v.length,3);
  assert.equal(new Set([...a,...v].map(x=>x.instanceId)).size,6);
  assert.deepEqual(a,groundSalvageCatalog('aegis'));
  assert.ok(v.every(x=>!x.identified));
  assert.ok(Object.isFrozen(a)&&Object.isFrozen(a[0]));
  assert.deepEqual(groundSalvageCatalog('constructor'),[]);
});
test('only a real fallen nearby contact reveals equipment',()=>{
  const live=startGroundCombat(world,start);
  assert.equal(groundLootPreview(world,live,'venn','aegis').reason,'not-fallen');
  const dead=combatFire(world,live,'dorn','aegis');
  assert.equal(groundLootPreview(world,dead,'venn','aegis').reason,'too-far');
  assert.deepEqual(groundLootPreview(world,dead,'venn','veil').items,[]);
  assert.deepEqual(groundLootPreview(world,dead,'nobody','aegis').items,[]);
  assert.deepEqual(groundLootPreview(world,state(),'venn','aegis').items,groundSalvageCatalog('aegis'));
});
test('pickup costs one order, is immutable, survives replay and cannot duplicate or inject items',()=>{
  const before=state(),after=combatLoot(world,before,'venn','aegis',item);
  assert.equal(after.officers.find(o=>o.id==='venn').ap,1);
  assert.deepEqual(groundRecoveredEquipment(before,'venn'),[]);
  assert.deepEqual(groundRecoveredEquipment(after,'venn').map(x=>x.instanceId),[item]);
  assert.deepEqual(groundRecoveredEquipment(after,'dorn'),[]);
  assert.equal(groundLootPreview(world,after,'venn','aegis').items.length,2);
  assert.deepEqual(after,replayGroundCombat(world,start,[shot,move,pick]));
  assert.throws(()=>combatLoot(world,after,'venn','aegis',item),/unavailable/);
  assert.throws(()=>combatLoot(world,before,'venn','aegis','k47:veil:sensor-jammer'),/unavailable/);
  assert.throws(()=>combatLoot(world,before,'venn','aegis','free-item'),/unavailable/);
  assert.throws(()=>replayGroundCombat(world,start,[shot,move,pick,pick]),/unavailable/);
  assert.throws(()=>replayGroundCombat(world,start,[pick]),/not-fallen/);
  const exhausted=combatLoot(world,after,'venn','aegis','k47:aegis:field-medkit');
  assert.throws(()=>combatLoot(world,exhausted,'venn','aegis','k47:aegis:pulse-carbine'),/No orders/);
});
test('reset does not retain recovered gear from an abandoned combat attempt',()=>{
  assert.equal(groundRecoveredEquipment(replayGroundCombat(world,start,[shot,move,pick]),'venn').length,1);
  assert.equal(groundRecoveredEquipment(replayGroundCombat(world,start,[]),'venn').length,0);
});
test('a ceasefire cannot turn a living contact into a loot source',()=>{
  const initial=startGroundCombat(world,[{id:'dorn',x:10,y:3}]);
  const truce=combatParley(world,initial,'dorn');
  assert.equal(truce.phase,'truce');
  assert.deepEqual(groundLootPreview(world,truce,'dorn','aegis').items,[]);
  assert.throws(()=>combatLoot(world,truce,'dorn','aegis',item),/not-squad-phase/);
});
