import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_SCENARIO_CHECKPOINT_BYTES,serializeScenarioCheckpoint,deserializeScenarioCheckpoint} from '../src/isoScenarioCheckpoint.ts';
import {serializeHostileEncounterCheckpoint,deserializeHostileEncounterCheckpoint} from '../src/isoScenarioHostileCheckpoint.ts';
import {serializeCombatEncounterCheckpoint,deserializeCombatEncounterCheckpoint} from '../src/isoScenarioCombatCheckpoint.ts';
import {serializeCombatReplay,deserializeCombatReplay} from '../src/isoScenarioCombatReplay.ts';

const codecs=[
  [1,'tactical',serializeScenarioCheckpoint,deserializeScenarioCheckpoint],
  [2,'hostile encounter',serializeHostileEncounterCheckpoint,deserializeHostileEncounterCheckpoint],
  [3,'combat encounter',serializeCombatEncounterCheckpoint,deserializeCombatEncounterCheckpoint],
  [4,'combat replay',serializeCombatReplay,deserializeCombatReplay],
];
for(const [version,label,serialize,deserialize] of codecs){
  test(label+' retains its exact envelope and rejects every other version',()=>{
    const raw=serialize('relay',[]);
    assert.equal(raw,JSON.stringify({version,scenarioId:'relay',actions:[]}));
    assert.deepEqual(deserialize(raw).actions,[]);
    for(const [other,,encode] of codecs){
      if(other!==version)assert.throws(()=>deserialize(encode('relay',[])),{
        name:'TypeError',message:'Incompatible '+label+' checkpoint',
      });
    }
  });
  test(label+' preserves malformed, oversized and incompatible rejection categories',()=>{
    for(const raw of [null, ' '.repeat(MAX_SCENARIO_CHECKPOINT_BYTES+1)])
      assert.throws(()=>deserialize(raw),{name:'TypeError',message:'Invalid '+label+' checkpoint size'});
    assert.throws(()=>deserialize('{'),{name:'TypeError',message:'Malformed '+label+' checkpoint'});
    const valid={version,scenarioId:'relay',actions:[]};
    for(const value of [null,[],{...valid,health:99},{...valid,scenarioId:'constructor'},{...valid,actions:null},{version,scenarioId:'relay'}])
      assert.throws(()=>deserialize(JSON.stringify(value)),{name:'TypeError',message:'Incompatible '+label+' checkpoint'});
    assert.throws(()=>deserialize(JSON.stringify({...valid,actions:[{type:'forged'}]})),TypeError);
  });
}
