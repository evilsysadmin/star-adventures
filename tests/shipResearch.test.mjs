import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendResolvedSalvage} from '../src/groundResolvedSalvage.mjs';
import {startShipSalvage,bankGroundSalvage} from '../src/shipSalvage.mjs';
import {shipFieldGear,startShipResearch,replayShipResearch,shipResearchPreview,identifyShipEquipment,serializeShipResearch,deserializeShipResearch} from '../src/shipResearch.mjs';
const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const comms='k47:veil:encrypted-comms',pad='k47:veil:access-datapad',jammer='k47:veil:sensor-jammer';
const record={version:1,start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],resolved:'victory',journal:[
  {type:'fire',officer:'dorn',hostile:'veil'},
  {type:'loot',officer:'dorn',hostile:'veil',item:comms},
  {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'},
]};
const snapshot={version:1,origin:{x:14,y:8,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
const recovered=appendResolvedSalvage(world,appendResolvedSalvage(world,record,snapshot,'venn','veil',pad),snapshot,'venn','veil',jammer);
const cargo=bankGroundSalvage(world,startShipSalvage(),recovered).save;
const item=(research,id)=>replayShipResearch(world,cargo,research).find(x=>x.instanceId===id);
test('unknown gear requires real specialist skill; preview never discloses report',()=>{
  const research=startShipResearch();
  assert.equal(item(research,comms).identified,false);
  assert.deepEqual(shipResearchPreview(world,cargo,research,'venn',comms),
    {ok:true,reason:null,discipline:'science',required:4,skill:4});
  assert.equal(shipResearchPreview(world,cargo,research,'dorn',comms).reason,'insufficient-skill');
  assert.equal(shipResearchPreview(world,cargo,research,'venn',jammer).reason,'insufficient-skill');
  assert.equal(shipResearchPreview(world,cargo,research,'rhee',jammer).ok,true);
  assert.equal(shipResearchPreview(world,cargo,research,'mira',pad).ok,true);
  assert.equal(shipResearchPreview(world,cargo,research,'fake',pad).reason,'unknown-officer');
});
test('successful analysis identifies the specific item, keeps provenance and survives replay',()=>{
  const initial=startShipResearch();
  const next=identifyShipEquipment(world,cargo,initial,'venn',comms);
  assert.equal(initial.commands.length,0);
  assert.equal(item(next,comms).identified,true);
  assert.equal(item(next,comms).recoveredBy,'dorn');
  assert.equal(item(next,comms).analysis.officer,'venn');
  assert.ok(item(next,comms).analysis.report.length>0);
  assert.equal(item(next,pad).identified,false);
  const restored=deserializeShipResearch(world,cargo,serializeShipResearch(world,cargo,next));
  assert.deepEqual(replayShipResearch(world,cargo,restored),replayShipResearch(world,cargo,next));
  assert.throws(()=>identifyShipEquipment(world,cargo,next,'venn',comms),/already-identified/);
  const second=identifyShipEquipment(world,cargo,next,'rhee',jammer);
  assert.equal(item(second,jammer).analysis.discipline,'engineering');
});
test('unextracted gear, insufficient skills and fabricated reports fail closed',()=>{
  const research=startShipResearch();
  assert.throws(()=>identifyShipEquipment(world,startShipSalvage(),research,'venn',comms));
  assert.throws(()=>identifyShipEquipment(world,cargo,research,'dorn',comms),/insufficient-skill/);
  assert.throws(()=>identifyShipEquipment(world,cargo,research,'venn','made-up'),/not-in-cargo/);
  assert.throws(()=>replayShipResearch(world,cargo,{version:1,commands:[{officer:'venn',item:comms,report:'forged'}]}),/Invalid research command/);
  assert.throws(()=>replayShipResearch(world,cargo,{version:99,commands:[]}),/Invalid ship research/);
});
test('adding new cargo does not erase previously completed identification',()=>{
  const first=bankGroundSalvage(world,startShipSalvage(),record).save;
  const research=identifyShipEquipment(world,first,startShipResearch(),'venn',comms);
  const expanded=bankGroundSalvage(world,first,recovered).save;
  const items=replayShipResearch(world,expanded,research);
  assert.equal(items.find(x=>x.instanceId===comms).identified,true);
  assert.equal(items.find(x=>x.instanceId===pad).identified,false);
});

test('only identified devices with a use on the surface travel with the team',()=>{
  const gear=research=>shipFieldGear(replayShipResearch(world,cargo,research));
  let research=startShipResearch();
  assert.deepEqual(gear(research),[]);
  research=identifyShipEquipment(world,cargo,research,'venn',pad);
  assert.deepEqual(gear(research),['access-datapad']);
  research=identifyShipEquipment(world,cargo,research,'rhee',jammer);
  assert.deepEqual(gear(research),['access-datapad','sensor-jammer']);
  research=identifyShipEquipment(world,cargo,research,'venn',comms);
  assert.deepEqual(gear(research),['access-datapad','encrypted-comms','sensor-jammer']);
});

test('the Aegis field medkit is recognisable gear and travels without analysis',()=>{
  const fought={version:1,start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],resolved:'victory',journal:[
    {type:'fire',officer:'dorn',hostile:'veil'},
    {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'},
  ]};
  // After the fight Venn stands beside the Aegis body (11,3).
  const beside={...snapshot,origin:{x:11,y:4,heading:'N'}};
  const searched=['field-medkit','energy-cell'].reduce((done,id)=>
    appendResolvedSalvage(world,done,beside,'venn','aegis','k47:aegis:'+id),fought);
  const hold=bankGroundSalvage(world,startShipSalvage(),searched).save;
  assert.deepEqual(shipFieldGear(replayShipResearch(world,hold,startShipResearch())),['energy-cell','field-medkit']);
});
