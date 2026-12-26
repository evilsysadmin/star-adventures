import test from 'node:test';
import assert from 'node:assert/strict';
import { searchGroundCells, groundPathTo } from '../src/groundPathSearch.mjs';

const scene = {width:3,height:3};
const origin = {x:1,y:1};

test('surface traversal preserves N/E/S/W discovery and shortest-path tie breaks', () => {
  const {previous:tree,cells} = searchGroundCells(scene,origin,new Set());
  assert.deepEqual(cells.map(cell => `${cell.x},${cell.y}`), [...tree.keys()]);
  assert.deepEqual([...tree.keys()], ['1,1','1,0','2,1','1,2','0,1','2,0','0,0','2,2','0,2']);
  assert.deepEqual(groundPathTo(tree,'2,0'), [origin,{x:1,y:0},{x:2,y:0}]);
  assert.deepEqual(groundPathTo(tree,'1,1'), [origin]);
});

test('blocked cells and early termination retain the same reachable path', () => {
  const blocked = new Set(['1,0','0,1','0,2','1,2']);
  const {previous:full} = searchGroundCells(scene,origin,blocked);
  const {previous:partial} = searchGroundCells(scene,origin,blocked,'2,0');
  assert.deepEqual(groundPathTo(partial,'2,0'), [origin,{x:2,y:1},{x:2,y:0}]);
  assert.deepEqual(groundPathTo(partial,'2,0'), groundPathTo(full,'2,0'));
  assert.equal(groundPathTo(full,'0,0'), null);
  assert.equal(groundPathTo(full,'1,0'), null);
  assert.deepEqual([...blocked], ['1,0','0,1','0,2','1,2']);
});
