import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startGroundCombat,combatShotPreview,combatFire,groundCarbineCarrier,replayGroundCombat} from '../src/groundCombat.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const team=[{id:'venn',x:10,y:4},{id:'dorn',x:8,y:4},{id:'mira',x:7,y:4}];

test('the Aegis carbine gives its one carrier heavy fire',()=>{
  const bare=startGroundCombat(world,team);
  assert.equal(groundCarbineCarrier(bare),null);
  assert.deepEqual(combatShotPreview(world,bare,'venn','aegis'),{ok:true,damage:1,remainingHp:1});
  const armed=startGroundCombat(world,team,['pulse-carbine']);
  assert.equal(groundCarbineCarrier(armed),'venn');
  assert.deepEqual(combatShotPreview(world,armed,'venn','aegis'),{ok:true,damage:2,remainingHp:0,carbine:true});
  // Trained fire is unchanged and never credited to the carbine.
  assert.deepEqual(combatShotPreview(world,armed,'dorn','aegis').carbine,undefined);
  assert.equal(combatShotPreview(world,armed,'dorn','aegis').damage,2);
  // One carbine: the second untrained officer still fires light.
  assert.equal(combatShotPreview(world,armed,'mira','aegis').damage,1);
  // The landing order decides who carries it.
  assert.equal(groundCarbineCarrier(startGroundCombat(world,[team[2],team[1],team[0]],['pulse-carbine'])),'mira');
  assert.equal(groundCarbineCarrier(startGroundCombat(world,[team[1]],['pulse-carbine'])),null);
  const after=combatFire(world,armed,'venn','aegis');
  assert.equal(after.hostiles.find(unit=>unit.id==='aegis').hp,0);
  assert.equal(after.log.at(-1).damage,2);
  // A saved encounter replays with the gear it was recorded with.
  const journal=[{type:'fire',officer:'venn',hostile:'aegis'}];
  assert.equal(replayGroundCombat(world,team,journal,['pulse-carbine']).hostiles.find(unit=>unit.id==='aegis').hp,0);
  assert.equal(replayGroundCombat(world,team,journal).hostiles.find(unit=>unit.id==='aegis').hp,1);
});
