import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendResolvedSalvage} from '../../src/groundResolvedSalvage.mjs';
import {bankOnReturn} from '../src/shipSalvageSession.ts';
import {spendEmergencyCellAboard,readSpentItems,SHIP_CONSUMED_KEY} from '../src/shipConsumablesSession.ts';
import {writeVerifiedCheckpoint} from '../src/verifiedCheckpoint.ts';
import {saveGroundCache,GROUND_CACHE_KEY} from '../src/groundCacheSession.ts';
import {saveGroundStance,STANCE_KEY} from '../src/groundStanceSession.ts';
import {savePatrolBeat,PATROL_BEAT_KEY} from '../src/groundPatrolSession.ts';

function store() {
  const values = new Map([['unrelated','keep']]);
  return {getItem:key=>values.get(key)??null,setItem:(key,raw)=>values.set(key,raw)};
}

test('verified writes serialize once, address one key and preserve unrelated data',()=>{
  const storage=store();
  let calls=0;
  assert.equal(writeVerifiedCheckpoint(storage,'checkpoint',()=>{calls++;return '{"version":1}';}),true);
  assert.equal(calls,1);
  assert.equal(storage.getItem('checkpoint'),'{"version":1}');
  assert.equal(storage.getItem('unrelated'),'keep');
});

test('missing storage, serialization errors, quota errors and readback failures do not acknowledge',()=>{
  const storage=store();
  let calls=0;
  assert.equal(writeVerifiedCheckpoint(null,'checkpoint',()=>{calls++;return 'raw';}),false);
  assert.equal(calls,0);
  assert.equal(writeVerifiedCheckpoint(storage,'checkpoint',()=>{throw Error('invalid');}),false);
  assert.equal(storage.getItem('checkpoint'),null);
  for(const broken of [
    {...storage,setItem(){throw Error('quota');}},
    {...storage,setItem(){}},
    {...storage,getItem(){throw Error('read denied');}},
    {...storage,getItem(){return 'different';}},
  ])assert.equal(writeVerifiedCheckpoint(broken,'checkpoint',()=> 'raw'),false);
});

test('ground checkpoint writers retain the exact key, payload and acknowledgement contract',()=>{
  const cases=[
    [GROUND_CACHE_KEY,s=>saveGroundCache({version:1,entries:[]},s),{version:1,entries:[]}],
    [STANCE_KEY,s=>saveGroundStance('crawl',s),{version:1,stance:'crawl'}],
    [PATROL_BEAT_KEY,s=>savePatrolBeat(3,s,[{hostile:'veil',beat:2,x:1,y:2}]),{version:1,beat:3,alerts:[{hostile:'veil',beat:2,x:1,y:2}]}],
  ];
  for(const [key,save,data] of cases){
    const storage=store();
    assert.equal(save(null),false);
    assert.equal(save({...storage,setItem(){}}),false);
    assert.equal(save(storage),true);
    assert.equal(storage.getItem(key),JSON.stringify(data));
    assert.equal(storage.getItem('unrelated'),'keep');
  }
  const storage=store();
  assert.equal(saveGroundStance('invalid',storage),false);
  assert.equal(storage.getItem(STANCE_KEY),null);
});

test('emergency cell is acknowledged once, only after the spend journal reads back',()=>{
  const world=JSON.parse(readFileSync(new URL('../../content/scenes/meridian.json',import.meta.url),'utf8'));
  const cell='k47:aegis:energy-cell';
  const fought={version:1,resolved:'victory',start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
    journal:[{type:'fire',officer:'dorn',hostile:'veil'},{type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}]};
  const beside={version:1,origin:{x:11,y:4,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
  const storage=store();
  const record=appendResolvedSalvage(world,fought,beside,'venn','aegis',cell);
  assert.equal(bankOnReturn(world,record,storage).added,1);
  assert.equal(spendEmergencyCellAboard(world,{...storage,setItem(){}}),false);
  assert.equal(storage.getItem(SHIP_CONSUMED_KEY),null);
  assert.deepEqual(readSpentItems(world,storage),[]);
  assert.equal(spendEmergencyCellAboard(world,storage),true);
  assert.deepEqual(readSpentItems(world,storage),[cell]);
  assert.equal(spendEmergencyCellAboard(world,storage),false);
  assert.equal(storage.getItem('unrelated'),'keep');
});
