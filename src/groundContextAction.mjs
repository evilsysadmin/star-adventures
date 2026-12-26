// Context-sensitive default order for a primary click/tap on the planetary
// ground (Away Team style): with crew selected, the clicked cell decides the
// order. Free floor moves; a usable station is used when the selected
// officer already stands beside it, otherwise the officer approaches the
// nearest free side and uses it on arrival. Pure rules: no UI or storage.

const STATION_ORDERS = Object.freeze({
  probe: 'inspect-probe',
  'relief-point': 'assist-civilians',
  'perimeter-uplink': 'perimeter-contact',
  'sensor-vault': 'recover-archive',
});
// Transitions an adjacent officer can operate. The caller still owns the
// explicit request and the whole-team confirmation: this only names the order.
const TRANSITION_ORDERS = Object.freeze({ 'beam-out': 'return-transport' });

const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const key = (x, y) => x + ',' + y;

/**
 * @param {object} input
 * @param {string|null} input.cell clicked canonical cell "x,y", or null off-grid
 * @param {boolean} input.onOfficer the pointer hit a visible officer
 * @param {number} input.selectedCount number of selected officers
 * @param {{x:number,y:number}|null} input.officer the single selected officer, if exactly one
 * @param {ReadonlyArray<{id:string,type:string,x:number,y:number}>} input.objects scene objects
 * @param {ReadonlySet<string>} input.blocked blocked cells
 * @param {number} input.width grid width
 * @param {number} input.height grid height
 */
export function groundContextAction({ cell, onOfficer, selectedCount, officer, objects, blocked, width, height }) {
  if (onOfficer || cell === null || selectedCount < 1) return { kind: 'select' };
  const [x, y] = cell.split(',').map(Number);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= width || y >= height)
    return { kind: 'select' };
  const object = objects.find(item => item.x === x && item.y === y);
  if (!object) return blocked.has(cell) ? { kind: 'blocked', cell } : { kind: 'move', cell };
  const order = (object.type === 'station' ? STATION_ORDERS : object.type === 'transition' ? TRANSITION_ORDERS : {})[object.id] ?? null;
  const from = officer ? { x: Math.round(officer.x), y: Math.round(officer.y) } : null;
  if (order && from && Math.abs(from.x - x) + Math.abs(from.y - y) === 1)
    return { kind: 'use', station: object.id, order };
  const sides = SIDES.map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter(p => p.x >= 0 && p.y >= 0 && p.x < width && p.y < height &&
      !blocked.has(key(p.x, p.y)) && !objects.some(item => item.x === p.x && item.y === p.y));
  if (!sides.length) return { kind: 'blocked', cell };
  const origin = from ?? sides[0];
  sides.sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y));
  return { kind: 'approach', station: object.id, order: officer ? order : null, cell: key(sides[0].x, sides[0].y) };
}
