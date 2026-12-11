import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bankOnReturn,readShipCargo,SHIP_SALVAGE_KEY} from '../src/shipSalvageSession.ts';
import {createAccountStorage} from '../src/identityStorage.ts';
const world=JSON.parse(readFileSync(new URL('../../content/scenes/meridian.json',import.meta.url),'utf8'));
const item='k47:veil:encrypted-comms';
const record={version:1,start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],resolved:'victory',journal:[
  {type:'fire',officer:'dorn',hostile:'veil'},
  {type:'loot',officer:'dorn',hostile:'veil',item},
  {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'},
]};
function storage(){
  const data=new Map();
  return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,
    getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),
    removeItem:key=>data.delete(key),clear:()=>data.clear()};
}
test('bank first, retry safely, retain cargo when ground sidecar disappears',()=>{
  const store=storage();
  store.setItem('ground',JSON.stringify(record));
  assert.deepEqual(bankOnReturn(world,record,store),{ok:true,added:1});
  assert.deepEqual(bankOnReturn(world,record,store),{ok:true,added:0});
  assert.equal(store.getItem('ground'),JSON.stringify(record));
  store.removeItem('ground');
  assert.deepEqual(readShipCargo(world,store).map(x=>x.instanceId),[item]);
});
test('failed or silently dropped write cannot acknowledge extraction',()=>{
  const store=storage();
  assert.deepEqual(bankOnReturn(world,record,null),{ok:false,added:0});
  assert.deepEqual(bankOnReturn(world,record,{...store,setItem(){throw Error('quota');}}),{ok:false,added:0});
  assert.deepEqual(bankOnReturn(world,record,{...store,setItem(){}}),{ok:false,added:0});
  assert.equal(store.getItem(SHIP_SALVAGE_KEY),null);
  store.setItem(SHIP_SALVAGE_KEY,'corrupt');
  assert.deepEqual(bankOnReturn(world,record,store),{ok:false,added:0});
  assert.equal(store.getItem(SHIP_SALVAGE_KEY),'corrupt');
});
test('cargo stays scoped to the authenticated account',()=>{
  const backing=storage();
  const a=createAccountStorage(backing,'123e4567-e89b-42d3-a456-426614174000');
  const b=createAccountStorage(backing,'123e4567-e89b-42d3-a456-426614174001');
  assert.deepEqual(bankOnReturn(world,record,a),{ok:true,added:1});
  assert.deepEqual(readShipCargo(world,b),[]);
  assert.equal(backing.getItem(SHIP_SALVAGE_KEY),null);
  assert.equal(readShipCargo(world,a).length,1);
});
test('no resolved encounter or no recovered gear needs no cargo storage',()=>{
  assert.deepEqual(bankOnReturn(world,null,null),{ok:true,added:0});
  assert.deepEqual(bankOnReturn(world,{...record,resolved:null},null),{ok:true,added:0});
  const empty={...record,journal:record.journal.filter(c=>c.type!=='loot')};
  assert.deepEqual(bankOnReturn(world,empty,null),{ok:true,added:0});
});
