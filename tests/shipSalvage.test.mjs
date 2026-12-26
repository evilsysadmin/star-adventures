import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendResolvedSalvage} from '../src/groundResolvedSalvage.mjs';
import {startShipSalvage,replayShipSalvage,bankGroundSalvage,serializeShipSalvage,deserializeShipSalvage} from '../src/shipSalvage.mjs';
const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const start=[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}];
const comms='k47:veil:encrypted-comms',pad='k47:veil:access-datapad',jammer='k47:veil:sensor-jammer';
const record={version:1,start,resolved:'victory',journal:[
  {type:'fire',officer:'dorn',hostile:'veil'},
  {type:'loot',officer:'dorn',hostile:'veil',item:comms},
  {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'},
]};
const snapshot={version:1,origin:{x:14,y:8,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
test('extraction carries combat and exploration pickups to ship with actual provenance',()=>{
  const ground=appendResolvedSalvage(world,record,snapshot,'venn','veil',pad);
  const empty=startShipSalvage();
  const result=bankGroundSalvage(world,empty,ground);
  assert.equal(empty.receipts.length,0);
  assert.deepEqual(result.added.map(x=>[x.instanceId,x.recoveredBy,x.location]),[[comms,'dorn','ship'],[pad,'venn','ship']]);
  assert.ok(result.added.every(item=>!item.identified));
  const saved=deserializeShipSalvage(world,serializeShipSalvage(world,result.save));
  assert.deepEqual(replayShipSalvage(world,saved),result.added);
  assert.notEqual(result.save.receipts[0],ground);
});
test('retries and repeated landings do not duplicate already banked instances',()=>{
  const first=bankGroundSalvage(world,startShipSalvage(),record);
  const again=bankGroundSalvage(world,first.save,record);
  assert.equal(again.save,first.save);assert.deepEqual(again.added,[]);
  const second=appendResolvedSalvage(world,record,snapshot,'venn','veil',jammer);
  const banked=bankGroundSalvage(world,again.save,second);
  assert.deepEqual(banked.added.map(x=>x.instanceId),[jammer]);
  assert.deepEqual(replayShipSalvage(world,banked.save).map(x=>x.instanceId),[comms,jammer]);
  assert.equal(banked.save.receipts.length,2);
});
test('no fabricated items, unresolved/false outcomes or duplicate receipts restore',()=>{
  const saved=bankGroundSalvage(world,startShipSalvage(),record).save;
  assert.throws(()=>bankGroundSalvage(world,saved,{...record,resolved:null}),/resolved/);
  assert.throws(()=>bankGroundSalvage(world,saved,{...record,resolved:'truce'}),/Invalid resolved/);
  const forged={...record,journal:record.journal.map(c=>c.type==='loot'?{...c,item:'free-weapon'}:c)};
  assert.throws(()=>bankGroundSalvage(world,saved,forged),/unavailable/);
  assert.throws(()=>deserializeShipSalvage(world,JSON.stringify({...saved,receipts:[record,record]})),/Redundant/);
  assert.throws(()=>replayShipSalvage(world,{...saved,items:[{id:'fake'}]}),/Invalid ship salvage/);
  assert.throws(()=>replayShipSalvage(world,{...saved,version:99}),/Invalid ship salvage/);
});
test('peaceful extraction without loot creates no receipt',()=>{
  const truce={version:1,start:[{id:'venn',x:9,y:4},{id:'dorn',x:10,y:3},{id:'mira',x:7,y:4}],
    journal:[{type:'parley',officer:'dorn'}],resolved:'truce'};
  const empty=startShipSalvage();
  const result=bankGroundSalvage(world,empty,truce);
  assert.equal(result.save,empty);assert.deepEqual(result.added,[]);
});
