import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bankOnReturn,SHIP_SALVAGE_KEY} from '../src/shipSalvageSession.ts';
import {readShipLab,analyseShipCargo,SHIP_RESEARCH_KEY} from '../src/shipResearchSession.ts';
const world=JSON.parse(readFileSync(new URL('../../content/scenes/meridian.json',import.meta.url),'utf8'));
const comms='k47:veil:encrypted-comms',jammer='k47:veil:sensor-jammer';
const record={version:1,start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],resolved:'victory',journal:[
  {type:'fire',officer:'dorn',hostile:'veil'},
  {type:'loot',officer:'dorn',hostile:'veil',item:comms},{type:'loot',officer:'dorn',hostile:'veil',item:jammer},
  {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'},
]};
function storage(){
  const data=new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value))};
}
const loaded=()=>{const store=storage();assert.equal(bankOnReturn(world,record,store).added,2);return store;};
const entry=(store,id)=>readShipLab(world,store).entries.find(e=>e.item.instanceId===id);

test('each device proposes the most skilled qualified officer for its own discipline',()=>{
  const store=loaded();
  assert.deepEqual(entry(store,comms).analyst,{id:'venn',name:'Nara Venn',skill:4});
  assert.equal(entry(store,comms).discipline,'science');
  assert.deepEqual(entry(store,jammer).analyst,{id:'rhee',name:'Tao Rhee',skill:4});
  assert.equal(entry(store,jammer).discipline,'engineering');
});
test('an analysis persists once and cannot be repeated or done by an unqualified officer',()=>{
  const store=loaded();
  assert.equal(analyseShipCargo(world,store,'dorn',comms),'rejected');
  assert.equal(store.getItem(SHIP_RESEARCH_KEY),null);
  assert.equal(analyseShipCargo(world,store,'venn',comms),'identified');
  assert.equal(entry(store,comms).item.analysis.officer,'venn');
  assert.equal(entry(store,comms).analyst,null);
  assert.equal(entry(store,jammer).item.identified,false);
  assert.equal(analyseShipCargo(world,store,'venn',comms),'rejected');
});
test('a failed or silently dropped write never claims an identification',()=>{
  const store=loaded();
  assert.equal(analyseShipCargo(world,{...store,setItem(){throw Error('quota');}},'venn',comms),'not-saved');
  assert.equal(analyseShipCargo(world,{...store,setItem(){}},'venn',comms),'not-saved');
  assert.equal(analyseShipCargo(world,null,'venn',comms),'not-saved');
  assert.equal(entry(store,comms).item.identified,false);
});
test('unreadable journals are reported, kept as they are, and never hide valid cargo',()=>{
  const store=loaded();
  store.setItem(SHIP_RESEARCH_KEY,'corrupt');
  const lab=readShipLab(world,store);
  assert.equal(lab.status,'research-unreadable');
  assert.deepEqual(lab.entries.map(e=>[e.item.instanceId,e.item.identified,e.analyst]),[[comms,false,null],[jammer,false,null]]);
  assert.equal(analyseShipCargo(world,store,'venn',comms),'rejected');
  assert.equal(store.getItem(SHIP_RESEARCH_KEY),'corrupt');
  store.setItem(SHIP_SALVAGE_KEY,'corrupt');
  assert.deepEqual(readShipLab(world,store),{status:'cargo-unreadable',entries:[]});
  assert.equal(store.getItem(SHIP_SALVAGE_KEY),'corrupt');
});
test('an empty hold is simply empty',()=>{
  assert.deepEqual(readShipLab(world,storage()),{status:'ready',entries:[]});
  assert.deepEqual(readShipLab(world,null),{status:'ready',entries:[]});
});
