import test from 'node:test';
import assert from 'node:assert/strict';
import {walkableCells, walkableCellsSliced, insetDiamond} from '../src/groundWalkableArea.ts';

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

test('sliced evaluation gives the same cells, only once complete, and can be cancelled', () => {
  const grid = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) grid.push({x, y, key: x+','+y});
  const explored = new Set(grid.map(c => c.key).filter(k => k !== '4,3'));
  const obstacles = new Set(['2,2']);
  const rule = p => (p.x + p.y) % 3 !== 0;
  const expected = walkableCells(grid, explored, obstacles, rule);
  // Fake clock: every check costs 3 ms against a 8 ms budget -> several slices.
  let clock = 0, slices = 0; const queue = [];
  const schedule = run => { queue.push(run); return () => { const i = queue.indexOf(run); if (i >= 0) queue.splice(i, 1); }; };
  let result = null, calls = 0;
  walkableCellsSliced(grid, explored, obstacles, p => { clock += 3; calls++; return rule(p); },
    cells => { result = cells; }, {budgetMs: 8, schedule, now: () => clock});
  while (queue.length) { slices++; queue.shift()(); if (queue.length) assert.equal(result, null, 'no partial grid'); }
  assert.deepEqual(result, expected);
  assert.ok(slices > 3, 'work was split across slices: '+slices);
  assert.equal(calls, 18); // 20 cells - 1 hidden - 1 obstacle
  // Cancel mid-way: never reports.
  let late = null; queue.length = 0;
  const cancel = walkableCellsSliced(grid, explored, obstacles, p => { clock += 3; return rule(p); },
    cells => { late = cells; }, {budgetMs: 8, schedule, now: () => clock});
  queue.shift()(); cancel();
  while (queue.length) queue.shift()();
  assert.equal(late, null);
});
