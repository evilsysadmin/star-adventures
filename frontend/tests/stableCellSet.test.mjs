import test from 'node:test';
import assert from 'node:assert/strict';
import {sameCells} from '../src/stableCellSet.ts';

test('a fresh Set with the same cells counts as unchanged, in any order', () => {
  assert.equal(sameCells(new Set(['1,1','2,2']), new Set(['2,2','1,1'])), true);
});

test('crossing into a new tile (added, removed or swapped cell) is a change', () => {
  const before = new Set(['1,1','2,2']);
  assert.equal(sameCells(before, new Set(['1,1','2,2','3,2'])), false);
  assert.equal(sameCells(before, new Set(['1,1'])), false);
  assert.equal(sameCells(before, new Set(['1,1','3,3'])), false);
});
