import test from 'node:test';
import assert from 'node:assert/strict';
import {curbPlanterCells, curbShrubClumps, curbLampCells, CURB_TOP_RISE, SHRUB_MAX_HEIGHT} from '../src/groundCurbPlanters.ts';

const walls = [{x:2,y:7},{x:3,y:7},{x:4,y:7},{x:12,y:7},{x:3,y:2}];

test('planters grow only on discovered south-curb wall cells inside the colony', () => {
  const explored = new Set(['2,7','3,7','12,7','3,2']);
  assert.deepEqual(curbPlanterCells(walls, explored).map(c => c.key), ['2,7','3,7']);
  assert.deepEqual(curbShrubClumps(walls, new Set()), []);
});

test('every shrub stays on its own curb cell and below the cutaway height', () => {
  const explored = new Set(walls.map(c => c.x+','+c.y));
  const clumps = curbShrubClumps(walls, explored);
  assert.equal(clumps.length, 9);
  for (const c of clumps) {
    const [x,y] = c.cell.split(',').map(Number);
    const center = {x:440+(x-y)*40, y:52+(x+y)*20};
    // Inside the cell's own diamond horizontally...
    assert.ok(Math.abs(c.cx-center.x) + 2*Math.abs((c.cy+CURB_TOP_RISE+c.r*.55)-center.y) <= 40);
    // ...and the foliage never rises past the knee-high limit above the curb
    // surface right beneath it (the row runs diagonally on screen).
    const t = (c.cx-center.x)/40;
    const surface = center.y + 20*t - CURB_TOP_RISE;
    const top = c.cy - c.r*.8;
    assert.ok(surface - top <= SHRUB_MAX_HEIGHT, c.cell+' too tall');
    assert.ok(surface - top > 4, c.cell+' invisible');
  }
});

test('a curb cell with a station right behind it stays clear', () => {
  const explored = new Set(walls.map(c => c.x+','+c.y));
  const cells = curbPlanterCells(walls, explored, [{x:3,y:6}]).map(c => c.key);
  assert.deepEqual(cells, ['2,7','4,7']);
});

test('lamp posts stand only on the two ends of the discovered curb run', () => {
  const run = [2,3,4,5,6,7].map(x => ({x,y:7}));
  const all = new Set(run.map(c => c.x+','+c.y));
  assert.deepEqual(curbLampCells(run, all).map(c => c.key), ['2,7','7,7']);
  // Partially discovered: the lamps follow the known ends, never the fog.
  assert.deepEqual(curbLampCells(run, new Set(['4,7','5,7'])).map(c => c.key), ['4,7','5,7']);
  assert.deepEqual(curbLampCells(run, new Set()), []);
});
