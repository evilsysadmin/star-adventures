import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendResolvedSalvage} from '../src/groundResolvedSalvage.mjs';
import {bankGroundSalvage,startShipSalvage} from '../src/shipSalvage.mjs';
import {startShipConsumption,replayShipConsumption,availableEmergencyCell,spendEmergencyCell,EMERGENCY_CELL} from '../src/shipConsumables.mjs';
import {emergencyReturnOffer} from '../src/groundSquadInteractions.mjs';
import {applyExploration} from '../src/spatial.mjs';
import {shipFieldGear,replayShipResearch,startShipResearch} from '../src/shipResearch.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const cell='k47:aegis:energy-cell';
const fought={version:1,resolved:'victory',start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
  journal:[{type:'fire',officer:'dorn',hostile:'veil'},{type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}]};
const beside={version:1,origin:{x:11,y:4,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
const hold=bankGroundSalvage(world,startShipSalvage(),
  appendResolvedSalvage(world,fought,beside,'venn','aegis',cell)).save;

test('the Aegis energy cell is recognisable gear that is spent once',()=>{
  assert.deepEqual(shipFieldGear(replayShipResearch(world,hold,startShipResearch())),[EMERGENCY_CELL]);
  const ledger=startShipConsumption();
  assert.equal(availableEmergencyCell(world,hold,ledger),cell);
  assert.equal(availableEmergencyCell(world,startShipSalvage(),ledger),null);
  const spent=spendEmergencyCell(world,hold,ledger);
  assert.deepEqual(ledger.used,[]);
  assert.deepEqual(replayShipConsumption(world,hold,JSON.parse(JSON.stringify(spent))),[cell]);
  assert.equal(availableEmergencyCell(world,hold,spent),null);
  assert.throws(()=>spendEmergencyCell(world,hold,spent),/No energy cell/);
  // A ledger cannot spend what the hold does not hold, twice, or anything else.
  for(const used of [[cell,cell],['k47:aegis:field-medkit'],['k47:veil:sensor-jammer'],[42]])
    assert.throws(()=>replayShipConsumption(world,hold,{version:1,used}),/Invalid spent item/);
  assert.throws(()=>replayShipConsumption(world,hold,{version:2,used:[]}),/Invalid consumption ledger/);
  assert.throws(()=>replayShipConsumption(world,startShipSalvage(),spent),/Invalid spent item/);
});

test('an emergency return offers the transport from anywhere on the surface',()=>{
  const far={version:1,area:'surface',x:13,y:1,heading:'E',pending:null};
  const offer=emergencyReturnOffer(world,far);
  assert.deepEqual(offer.state,{...far,pending:{id:'beam-out',to:'bridge'}});
  assert.equal(offer.event.type,'transition-offered');
  const home=applyExploration(world,offer.state,{type:'confirm'});
  assert.equal(home.state.area,'bridge');
  assert.throws(()=>emergencyReturnOffer(world,offer.state),/idle surface/);
  assert.throws(()=>emergencyReturnOffer(world,{version:1,area:'bridge',x:3,y:5,heading:'N',pending:null}),/idle surface/);
});
