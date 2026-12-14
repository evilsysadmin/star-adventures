import { validateExploration, blockingTiles } from './spatial.mjs';

const HEADINGS = ['N', 'E', 'S', 'W'];
const ADJACENT = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const id = (x, y) => x + ',' + y;

function surfaceObstacles(scene) {
  return new Set(blockingTiles(scene).map(tile => id(tile.x, tile.y)));
}

// Breadth-first search from the squad anchor; stops early once `finish`
// is reached (null = explore everything reachable).
function searchSurface(scene, state, finish = null) {
  const obstacles = surfaceObstacles(scene);
  const queue = [{x:state.x, y:state.y}];
  const previous = new Map([[id(state.x, state.y), null]]);
  for (let cursor = 0; cursor < queue.length && !(finish && previous.has(finish)); cursor++) {
    const from = queue[cursor];
    for (const [dx,dy] of ADJACENT) {
      const x = from.x + dx, y = from.y + dy, next = id(x,y);
      if (x < 0 || y < 0 || x >= scene.width || y >= scene.height ||
          obstacles.has(next) || previous.has(next)) continue;
      previous.set(next, id(from.x,from.y));
      queue.push({x,y});
    }
  }
  return previous;
}

/** Every surface cell the whole squad can be ordered to (excluding where it
 * stands): exactly the destinations for which planGroundSquadRoute returns a
 * non-empty route, computed with ONE search instead of one per cell.
 */
export function reachableGroundSquadCells(world, state) {
  validateExploration(world, state);
  if (state.area !== 'surface' || state.pending !== null)
    throw new RangeError('Surface navigation is unavailable');
  const scene = world.scenes.surface;
  const cells = [...searchSurface(scene, state).keys()];
  return cells.filter(cell => cell !== id(state.x, state.y));
}

/** Shortest walkable cell path (start and end included) over the same grid
 * and obstacles as the squad planner, or null when unreachable. Used to
 * animate officers regrouping around a new squad anchor.
 */
export function groundSurfaceCellPath(world, from, to) {
  const scene = world.scenes.surface;
  if (!from || !to || !Number.isSafeInteger(from.x) || !Number.isSafeInteger(from.y) ||
      !Number.isSafeInteger(to.x) || !Number.isSafeInteger(to.y) ||
      from.x < 0 || from.y < 0 || from.x >= scene.width || from.y >= scene.height ||
      to.x < 0 || to.y < 0 || to.x >= scene.width || to.y >= scene.height)
    return null;
  const obstacles = surfaceObstacles(scene);
  if (obstacles.has(id(from.x, from.y))) return null;
  const finish = id(to.x, to.y);
  if (obstacles.has(finish)) return null;
  const previous = searchSurface(scene, from, finish);
  if (!previous.has(finish)) return null;
  const path = [];
  for (let current = finish; current !== null; current = previous.get(current)) {
    const [x,y] = current.split(',').map(Number);
    path.push({x,y});
  }
  return path.reverse();
}

/** Shortest deterministic route over the authoritative surface grid.
 * Returns a list of existing spatial commands, or null for unreachable terrain.
 * The UI must not mutate the domain state directly.
 */
export function planGroundSquadRoute(world, state, destination) {
  validateExploration(world, state);
  if (state.area !== 'surface' || state.pending !== null)
    throw new RangeError('Surface navigation is unavailable');
  const scene = world.scenes.surface;
  if (!destination || !Number.isSafeInteger(destination.x) || !Number.isSafeInteger(destination.y) ||
      destination.x < 0 || destination.y < 0 ||
      destination.x >= scene.width || destination.y >= scene.height)
    throw new TypeError('Invalid destination');
  const start = id(state.x, state.y), finish = id(destination.x, destination.y);
  if (surfaceObstacles(scene).has(finish)) return null;
  if (start === finish) return [];
  const previous = searchSurface(scene, state, finish);
  if (!previous.has(finish)) return null;
  const route = [];
  for (let current = finish; current !== start; current = previous.get(current)) {
    const [x,y] = current.split(',').map(Number);
    route.push({x,y});
  }
  route.reverse();
  const commands = [];
  let position = {x:state.x,y:state.y};
  let facing = HEADINGS.indexOf(state.heading);
  for (const next of route) {
    const dx = next.x - position.x, dy = next.y - position.y;
    const nextHeading = ADJACENT.findIndex(([ax,ay]) => ax === dx && ay === dy);
    if (nextHeading < 0) throw new Error('Nonadjacent path');
    const turns = (nextHeading - facing + 4) % 4;
    if (turns === 3) commands.push('turn-left');
    else for (let count = 0; count < turns; count++) commands.push('turn-right');
    commands.push('forward');
    facing = nextHeading;
    position = next;
  }
  return commands;
}
