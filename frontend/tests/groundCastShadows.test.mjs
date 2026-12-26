import test from 'node:test';
import assert from 'node:assert/strict';
import {convexHull, cellShadowPolygon, groundCastShadows, SHADOW_TILES} from '../src/groundCastShadows.ts';

test('hull of a square plus interior point is the square', () => {
  const hull = convexHull([{x:0,y:0},{x:2,y:0},{x:2,y:2},{x:0,y:2},{x:1,y:1}]);
  assert.equal(hull.length, 4);
  assert.ok(!hull.some(p => p.x === 1 && p.y === 1));
});

test('cell shadow contains the footprint and extends only down-left, away from the sun', () => {
  const poly = cellShadowPolygon(5, 5);
  const c = {x:440, y:52+200};
  // The real footprint's top and right corners stay on the polygon;
  // nothing reaches toward the upper-right sun.
  assert.ok(poly.some(p => p.x === c.x && p.y === c.y-20));
  assert.ok(poly.some(p => p.x === c.x+40 && p.y === c.y));
  assert.ok(Math.max(...poly.map(p => p.x)) <= c.x+40);
  assert.ok(Math.min(...poly.map(p => p.y)) >= c.y-20);
  // It reaches SHADOW_TILES along the grid's +y axis (screen down-left).
  assert.equal(Math.min(...poly.map(p => p.x)), c.x-40-40*SHADOW_TILES);
  assert.equal(Math.max(...poly.map(p => p.y)), c.y+20+20*SHADOW_TILES);
  assert.equal(poly.length, 4); // swept along its own edges: a parallelogram
});

test('only discovered blocked cells cast shadows', () => {
  const shadows = groundCastShadows([{x:1,y:1},{x:2,y:2}], new Set(['2,2']));
  assert.deepEqual(shadows.map(s => s.key), ['2,2']);
  assert.deepEqual(groundCastShadows([{x:1,y:1}], new Set()), []);
});

test('cutaway frontage curbs cast no building shadow', () => {
  const cells = [{x:3,y:7},{x:4,y:7},{x:6,y:4}];
  const all = new Set(cells.map(c => c.x+','+c.y));
  assert.deepEqual(groundCastShadows(cells, all, new Set(['3,7','4,7'])).map(s => s.key), ['6,4']);
});
