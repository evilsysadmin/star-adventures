import test from 'node:test';
import assert from 'node:assert/strict';
import { groundContextAction } from '../src/groundContextAction.mjs';

const objects = [
  { id: 'probe', type: 'station', x: 5, y: 5 },
  { id: 'sensor-vault', type: 'station', x: 2, y: 2 },
  { id: 'beam-out', type: 'transition', x: 8, y: 1 },
];
const base = { onOfficer: false, selectedCount: 1, officer: { x: 3, y: 5 }, objects,
  blocked: new Set(['4,4', '5,4']), width: 10, height: 10 };

test('no selection, an officer hit or off-grid keeps the selection gesture', () => {
  assert.equal(groundContextAction({ ...base, cell: '1,1', selectedCount: 0 }).kind, 'select');
  assert.equal(groundContextAction({ ...base, cell: '1,1', onOfficer: true }).kind, 'select');
  assert.equal(groundContextAction({ ...base, cell: null }).kind, 'select');
});

test('free floor with a selection moves directly, without a Mover mode', () => {
  assert.deepEqual(groundContextAction({ ...base, cell: '1,1' }), { kind: 'move', cell: '1,1' });
  assert.deepEqual(groundContextAction({ ...base, cell: '1,1', selectedCount: 3, officer: null }),
    { kind: 'move', cell: '1,1' });
});

test('a wall is refused instead of clearing the selection', () => {
  assert.deepEqual(groundContextAction({ ...base, cell: '4,4' }), { kind: 'blocked', cell: '4,4' });
});

test('an adjacent officer uses the station on the first click', () => {
  assert.deepEqual(groundContextAction({ ...base, cell: '5,5', officer: { x: 5, y: 6 } }),
    { kind: 'use', station: 'probe', order: 'inspect-probe' });
});

test('a distant officer approaches the nearest free side and keeps the order', () => {
  // North side 5,4 is a wall; west 4,5 is closest to the officer at 3,5.
  assert.deepEqual(groundContextAction({ ...base, cell: '5,5' }),
    { kind: 'approach', station: 'probe', order: 'inspect-probe', cell: '4,5' });
  assert.deepEqual(groundContextAction({ ...base, cell: '5,5', officer: { x: 7, y: 7 } }),
    { kind: 'approach', station: 'probe', order: 'inspect-probe', cell: '6,5' });
});

test('archive uses the selected adjacent officer; a group never operates it', () => {
  assert.deepEqual(groundContextAction({ ...base, cell: '2,2', officer: { x: 2, y: 3 } }),
    {kind:'use',station:'sensor-vault',order:'recover-archive'});
  assert.equal(groundContextAction({ ...base, cell:'2,2',selectedCount:3,officer:null }).order,null);
});

test('the return transporter is operable at hand, approached otherwise, and never invents other transitions', () => {
  assert.deepEqual(groundContextAction({ ...base, cell: '8,1', officer: { x: 8, y: 2 } }),
    { kind: 'use', station: 'beam-out', order: 'return-transport' });
  assert.deepEqual(groundContextAction({ ...base, cell: '8,1' }),
    { kind: 'approach', station: 'beam-out', order: 'return-transport', cell: '7,1' });
  const airlock = [{ id: 'airlock', type: 'transition', x: 8, y: 1 }];
  assert.deepEqual(groundContextAction({ ...base, objects: airlock, cell: '8,1', officer: { x: 8, y: 2 } }),
    { kind: 'approach', station: 'airlock', order: null, cell: '8,2' });
});

test('a formation approaches but never auto-uses a single-officer station', () => {
  const action = groundContextAction({ ...base, cell: '5,5', selectedCount: 3, officer: null });
  assert.equal(action.kind, 'approach');
  assert.equal(action.order, null);
});
