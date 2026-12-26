import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groundScannerReadings,GROUND_SCANNER} from '../src/groundScanner.mjs';
import {groundContacts} from '../src/groundCombat.mjs';

const world=JSON.parse(readFileSync(new URL('../content/scenes/meridian.json',import.meta.url),'utf8'));
const hostiles=world.scenes.surface.hostiles;

test('the science officer reads a sentry before stepping into its view',()=>{
  // 8,4 is outside Aegis's cone and its hearing, yet within scanner range.
  assert.deepEqual(groundContacts(world,[{id:'venn',x:8,y:4}]),[]);
  assert.deepEqual(groundScannerReadings([{id:'venn',x:8,y:4}],hostiles),[{hostile:'aegis',officer:'venn'}]);
  // One cell further back it is out of range.
  assert.deepEqual(groundScannerReadings([{id:'venn',x:7,y:4}],hostiles),[]);
  // Through walls: from the yard south of its post, Aegis and Velo both.
  assert.deepEqual(groundScannerReadings([{id:'venn',x:11,y:6}],hostiles).map(r=>r.hostile),['aegis','veil']);
});

test('only a trained scientist scans, and the fallen give no reading',()=>{
  assert.equal(GROUND_SCANNER.science,4);
  // Mira (science 3) and Dorn (1) stand where Venn would read Aegis.
  assert.deepEqual(groundScannerReadings([{id:'mira',x:8,y:4},{id:'dorn',x:9,y:5}],hostiles),[]);
  const fallen=hostiles.map(hostile=>({...hostile,hp:0}));
  assert.deepEqual(groundScannerReadings([{id:'venn',x:8,y:4}],fallen),[]);
  // Each contact is read once, by the first scientist in team order.
  assert.deepEqual(groundScannerReadings([{id:'mira',x:9,y:5},{id:'venn',x:8,y:4}],hostiles),
    [{hostile:'aegis',officer:'venn'}]);
  assert.throws(()=>groundScannerReadings(null,hostiles),/Invalid scanner input/);
});
