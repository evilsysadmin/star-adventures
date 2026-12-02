import test from 'node:test';
import assert from 'node:assert/strict';
import {walkableCells, insetDiamond} from '../src/groundWalkableArea.ts';

const cells = [[0,0],[1,0],[2,0],[0,1]].map(([x,y]) => ({x, y, key: x+','+y}));

test('only discovered, unobstructed cells the rules accept are walkable', () => {
  const explored = new Set(['0,0','1,0','2,0']);          // 0,1 undiscovered
  const obstacles = new Set(['1,0']);                      // wall/station
  const asked = [];
  const out = walkableCells(cells, explored, obstacles, p => { asked.push(p.x+','+p.y); return p.x !== 2; });
  assert.deepEqual(out, ['0,0']);                           // 2,0 refused by rules
  assert.deepEqual(asked, ['0,0','2,0']);                   // never asks about hidden/blocked cells
});

test('the highlight diamond is inset inside its tile', () => {
  assert.equal(insetDiamond({x:100,y:50}, 40, 20, .5), 'M100,40L120,50L100,60L80,50Z');
});
