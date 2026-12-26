import { validateExploration, HEADINGS } from './spatial.mjs';
import { GROUND_OFFSETS as ADJACENT, groundCellKey as id, groundBlockedCells as surfaceObstacles, searchGroundCells, groundPathTo } from './groundPathSearch.mjs';

/** Every surface cell the whole squad can be ordered to (excluding where it
 * stands): exactly the destinations for which planGroundSquadRoute returns a
 * non-empty route, computed with ONE search instead of one per cell.
 */
export function reachableGroundSquadCells(world, state) {
  validateExploration(world, state);
  if (state.area !== 'surface' || state.pending !== null)
    throw new RangeError('Surface navigation is unavailable');
  const scene = world.scenes.surface;
  const cells = [...searchGroundCells(scene, state, surfaceObstacles(scene)).previous.keys()];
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
  return groundPathTo(searchGroundCells(scene, from, obstacles, finish).previous, finish);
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
  const obstacles = surfaceObstacles(scene);
  if (obstacles.has(finish)) return null;
  if (start === finish) return [];
  const path = groundPathTo(searchGroundCells(scene, state, obstacles, finish).previous, finish);
  if (!path) return null;
  const route = path.slice(1);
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
