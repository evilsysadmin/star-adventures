import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateWorld} from '../src/spatial.mjs';
import {startAwayTeam} from '../src/awayTeam.mjs';
import {startGroundSquadPositions,orderGroundOfficerMove,replayGroundSquadPositions} from '../src/groundSquadPositions.mjs';
import {groundContacts} from '../src/groundCombat.mjs';
import {
  startGroundCache,replayGroundCache,groundCacheDetectPreview,groundCacheTakePreview,
  detectGroundCache,takeFromGroundCache,
} from '../src/groundCache.mjs';
import {bankGroundSalvage,startShipSalvage,replayShipSalvage,serializeShipSalvage,deserializeShipSalvage} from '../src/shipSalvage.mjs';
import {identifyShipEquipment,startShipResearch,replayShipResearch,shipFieldGear} from '../src/shipResearch.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const away=startAwayTeam();
const jammer='k47:veil-cache:sensor-jammer',pad='k47:veil-cache:access-datapad';
const walk=(snapshot,...orders)=>orders.reduce((snap,[id,x,y])=>
  orderGroundOfficerMove(world,away,snap,id,{x,y}).snapshot,snapshot);
const landed=startGroundSquadPositions(world,{version:1,area:'surface',x:4,y:5,heading:'N',pending:null},away);
// Venn slips along the north side to the far room; Dorn follows to the door.
const atDoor=walk(landed,['venn',9,4],['venn',13,4],['venn',13,3],['venn',13,2],['venn',13,1]);
const beside=walk(atDoor,['venn',15,1]);
// Venn steps onto the cache's (walkable) cell so Dorn can stand beside it.
const withDorn=walk(beside,['venn',16,1],['dorn',9,4],['dorn',13,4],['dorn',13,3],['dorn',13,2],['dorn',15,1]);

test('the cache is authored hidden floor that blocks nothing',()=>{
  assert.equal(validateWorld(world),true);
  assert.deepEqual(world.scenes.surface.caches,[{id:'veil-cache',label:'Alijo de Velo',x:16,y:1}]);
  const bad=structuredClone(world);bad.scenes.surface.caches[0].x=0;
  assert.throws(()=>validateWorld(bad),/cache/);
});

test('the route to the cache avoids every contact: a stealth run can reach it',()=>{
  for(const snapshot of [atDoor,beside,withDorn])
    assert.equal(groundContacts(world,replayGroundSquadPositions(world,away,snapshot).officers).length,0);
});

test('only a scientist with the cache in sight detects it, and only once',()=>{
  const journal=startGroundCache();
  assert.equal(groundCacheDetectPreview(world,journal,landed,'venn','veil-cache').reason,'out-of-sight');
  assert.equal(groundCacheDetectPreview(world,journal,withDorn,'dorn','veil-cache').reason,'not-a-scientist');
  assert.equal(groundCacheDetectPreview(world,journal,atDoor,'venn','veil-cache').ok,true);
  assert.equal(groundCacheDetectPreview(world,journal,atDoor,'rhee','veil-cache').reason,'not-deployed');
  assert.equal(groundCacheDetectPreview(world,journal,atDoor,'venn','other').reason,'unknown-cache');
  const found=detectGroundCache(world,journal,atDoor,'venn','veil-cache');
  assert.deepEqual(journal.entries,[]);
  assert.deepEqual(replayGroundCache(world,found).detected,[{cache:'veil-cache',officer:'venn'}]);
  assert.throws(()=>detectGroundCache(world,found,atDoor,'venn','veil-cache'),/already-detected/);
  assert.throws(()=>detectGroundCache(world,journal,landed,'venn','veil-cache'),/out-of-sight/);
});

test('any officer beside a detected cache takes each device once; F5 replays it',()=>{
  const empty=startGroundCache();
  assert.equal(groundCacheTakePreview(world,empty,beside,'venn','veil-cache').reason,'undetected');
  const found=detectGroundCache(world,empty,atDoor,'venn','veil-cache');
  assert.equal(groundCacheTakePreview(world,found,atDoor,'venn','veil-cache').reason,'too-far');
  assert.deepEqual(groundCacheTakePreview(world,found,withDorn,'dorn','veil-cache').items.map(x=>x.instanceId),[jammer,pad]);
  const one=takeFromGroundCache(world,found,withDorn,'dorn','veil-cache',jammer);
  const both=takeFromGroundCache(world,JSON.parse(JSON.stringify(one)),beside,'venn','veil-cache',pad);
  assert.deepEqual(replayGroundCache(world,both).taken.map(x=>[x.instanceId,x.recoveredBy,x.identified]),
    [[jammer,'dorn',false],[pad,'venn',false]]);
  assert.deepEqual(groundCacheTakePreview(world,both,beside,'venn','veil-cache').items,[]);
  // A fourth entry is more than one detection and two devices: refused outright.
  assert.throws(()=>takeFromGroundCache(world,both,beside,'venn','veil-cache',jammer),/Invalid cache journal/);
  assert.throws(()=>takeFromGroundCache(world,one,beside,'venn','veil-cache',jammer),/unavailable/);
  assert.throws(()=>takeFromGroundCache(world,found,beside,'venn','veil-cache','k47:veil:sensor-jammer'),/unavailable/);
  // Forged or malformed journals fail closed.
  assert.throws(()=>replayGroundCache(world,{...both,entries:[both.entries[1]]}),/undetected/);
  assert.throws(()=>replayGroundCache(world,{...both,entries:[{...both.entries[0],snapshot:landed}]}),/out-of-sight/);
  assert.throws(()=>replayGroundCache(world,{...both,entries:[{...both.entries[0],extra:1}]}),/Invalid cache entry/);
  assert.throws(()=>replayGroundCache(world,{...both,version:2}),/Invalid cache journal/);
});

test('cache devices reach the hold, are identified like any other and keep their effect',()=>{
  const found=detectGroundCache(world,startGroundCache(),atDoor,'venn','veil-cache');
  const taken=takeFromGroundCache(world,takeFromGroundCache(world,found,beside,'venn','veil-cache',jammer),beside,'venn','veil-cache',pad);
  const banked=bankGroundSalvage(world,startShipSalvage(),taken);
  assert.deepEqual(banked.added.map(x=>[x.instanceId,x.source,x.recoveredBy]),[[jammer,'veil-cache','venn'],[pad,'veil-cache','venn']]);
  const restored=deserializeShipSalvage(world,serializeShipSalvage(world,banked.save));
  assert.deepEqual(replayShipSalvage(world,restored).map(x=>x.instanceId),[jammer,pad]);
  assert.equal(bankGroundSalvage(world,restored,taken).save,restored,'the same journal is not banked twice');
  assert.equal(bankGroundSalvage(world,startShipSalvage(),found).added.length,0,'a detection alone carries nothing');
  const research=identifyShipEquipment(world,restored,identifyShipEquipment(world,restored,startShipResearch(),'rhee',jammer),'venn',pad);
  assert.deepEqual(shipFieldGear(replayShipResearch(world,restored,research)),['access-datapad','sensor-jammer']);
});
