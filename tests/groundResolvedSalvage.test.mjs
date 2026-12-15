import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {replayResolvedSalvage,resolvedLootPreview,resolvedRecoveredEquipment,appendResolvedSalvage} from '../src/groundResolvedSalvage.mjs';
const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const start=[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}];
const shot=(officer,hostile)=>({type:'fire',officer,hostile});
const comms='k47:veil:encrypted-comms',pad='k47:veil:access-datapad',jammer='k47:veil:sensor-jammer';
const journal=[shot('dorn','veil'),{type:'loot',officer:'dorn',hostile:'veil',item:comms},shot('venn','aegis'),shot('venn','aegis')];
const record={version:1,start,journal,resolved:'victory'};
const snapshot={version:1,origin:{x:14,y:8,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
test('legacy resolved record keeps combat loot and exposes only remaining equipment',()=>{
  assert.deepEqual(resolvedRecoveredEquipment(world,record,'dorn').map(x=>x.instanceId),[comms]);
  assert.deepEqual(resolvedLootPreview(world,record,snapshot,'venn','veil').items.map(x=>x.instanceId),[pad,jammer]);
});
test('postcombat pickup is immutable, free of AP and persists with combat loot on replay',()=>{
  const next=appendResolvedSalvage(world,record,snapshot,'venn','veil',pad);
  assert.equal(record.salvage,undefined);
  assert.deepEqual(replayResolvedSalvage(world,next).officers,replayResolvedSalvage(world,record).officers);
  const restored=JSON.parse(JSON.stringify(next));
  assert.deepEqual(resolvedRecoveredEquipment(world,restored,'venn').map(x=>x.instanceId),[pad]);
  assert.deepEqual(resolvedRecoveredEquipment(world,restored,'dorn').map(x=>x.instanceId),[comms]);
  assert.deepEqual(resolvedLootPreview(world,restored,snapshot,'venn','veil').items.map(x=>x.instanceId),[jammer]);
  assert.throws(()=>appendResolvedSalvage(world,restored,snapshot,'venn','veil',pad),/unavailable/);
  assert.throws(()=>appendResolvedSalvage(world,restored,snapshot,'venn','veil',comms),/unavailable/);
  assert.throws(()=>appendResolvedSalvage(world,restored,snapshot,'venn','veil','made-up'),/unavailable/);
  assert.throws(()=>replayResolvedSalvage(world,{...next,salvage:[next.salvage[0],next.salvage[0]]}),/unavailable/);
});
test('actual replayed positions gate access, and malformed or impossible snapshots fail',()=>{
  const far={...snapshot,origin:{x:2,y:10,heading:'N'}};
  assert.equal(resolvedLootPreview(world,record,far,'venn','veil').reason,'too-far');
  assert.throws(()=>appendResolvedSalvage(world,record,far,'venn','veil',pad),/too-far/);
  assert.throws(()=>appendResolvedSalvage(world,record,{...snapshot,commands:[{officerId:'venn',x:0,y:0}]},'venn','veil',pad));
  assert.throws(()=>appendResolvedSalvage(world,record,{...snapshot,squad:['mira','dorn','venn']},'venn','veil',pad));
  const next=appendResolvedSalvage(world,record,snapshot,'venn','veil',pad);
  assert.throws(()=>replayResolvedSalvage(world,{...next,salvage:[{...next.salvage[0],snapshot:far}]}),/too-far/);
});
test('truce survivors cannot be looted and false outcomes do not authorize salvage',()=>{
  const truce={version:1,start:[{id:'venn',x:9,y:4},{id:'dorn',x:10,y:3},{id:'mira',x:7,y:4}],
    journal:[{type:'parley',officer:'dorn'}],resolved:'truce'};
  assert.equal(resolvedLootPreview(world,truce,snapshot,'venn','aegis').reason,'not-fallen');
  assert.throws(()=>appendResolvedSalvage(world,truce,snapshot,'venn','aegis','k47:aegis:energy-cell'),/not-fallen/);
  assert.throws(()=>replayResolvedSalvage(world,{...record,resolved:'truce'}),/Invalid resolved/);
  assert.throws(()=>replayResolvedSalvage(world,{...record,resolved:null}),/requires a resolved/);
  assert.throws(()=>replayResolvedSalvage(world,{...record,salvage:null}),/Invalid salvage journal/);
});

test('a ceasefire lets its negotiator demand one Veil device, which reaches the ship',async()=>{
  const {truceTermsPreview,appendTruceTerms}=await import('../src/groundResolvedSalvage.mjs');
  const {bankGroundSalvage,startShipSalvage,replayShipSalvage}=await import('../src/shipSalvage.mjs');
  const truce={version:1,start:[{id:'venn',x:9,y:4},{id:'dorn',x:10,y:3},{id:'mira',x:7,y:4}],
    journal:[{type:'parley',officer:'dorn'}],resolved:'truce'};
  assert.deepEqual(truceTermsPreview(world,truce,'dorn','veil').items.map(x=>x.instanceId),[comms,pad,jammer]);
  // Only the negotiator sets terms; Aegis gives up nothing; survivors are never searched.
  assert.equal(truceTermsPreview(world,truce,'venn','veil').reason,'not-negotiator');
  assert.equal(truceTermsPreview(world,truce,'dorn','aegis').reason,'no-terms');
  assert.equal(resolvedLootPreview(world,truce,snapshot,'dorn','veil').reason,'not-fallen');
  assert.throws(()=>appendTruceTerms(world,truce,'venn','veil',pad),/not-negotiator/);
  assert.throws(()=>appendTruceTerms(world,truce,'dorn','veil','made-up'),/unavailable/);
  const agreed=appendTruceTerms(world,truce,'dorn','veil',pad);
  assert.equal(truce.salvage,undefined);
  assert.deepEqual(agreed.salvage,[{officer:'dorn',hostile:'veil',item:pad,terms:true}]);
  // One device, once: the demand survives F5 and closes the terms.
  const restored=JSON.parse(JSON.stringify(agreed));
  assert.deepEqual(resolvedRecoveredEquipment(world,restored,'dorn').map(x=>x.instanceId),[pad]);
  assert.equal(truceTermsPreview(world,restored,'dorn','veil').reason,'terms-settled');
  assert.throws(()=>appendTruceTerms(world,restored,'dorn','veil',jammer),/terms-settled/);
  assert.throws(()=>replayResolvedSalvage(world,{...agreed,salvage:[...agreed.salvage,{...agreed.salvage[0],item:jammer}]}),/terms-settled/);
  // A demand cannot be forged into a victory, or a body search into a demand.
  assert.throws(()=>replayResolvedSalvage(world,{...record,salvage:[{officer:'dorn',hostile:'veil',item:pad,terms:true}]}),/no-truce/);
  assert.throws(()=>replayResolvedSalvage(world,{...agreed,salvage:[{...agreed.salvage[0],terms:'yes'}]}),/Invalid salvage entry/);
  // Delivered unidentified to the hold, credited to the negotiator.
  const cargo=bankGroundSalvage(world,startShipSalvage(),restored);
  assert.deepEqual(cargo.added.map(x=>[x.instanceId,x.recoveredBy,x.identified]),[[pad,'dorn',false]]);
  assert.deepEqual(replayShipSalvage(world,cargo.save).map(x=>x.instanceId),[pad]);
});
