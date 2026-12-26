// Shared deterministic surface traversal. Callers own state/coordinate validation.
// N/E/S/W order is part of the save replay and formation tie-breaking contract.
import { blockingTiles } from './spatial.mjs';

export const GROUND_OFFSETS = Object.freeze([[0,-1],[1,0],[0,1],[-1,0]].map(Object.freeze));
export const groundCellKey = (x,y) => x + ',' + y;
function groundCellFromKey(key) {
  const [x,y] = key.split(',').map(Number);
  return {x,y};
}
export const groundBlockedCells = scene => new Set(blockingTiles(scene).map(cell => groundCellKey(cell.x,cell.y)));

// A null finish explores every reachable cell. The insertion order of the
// returned predecessor map and cells match BFS discovery order (including the origin).
export function searchGroundCells(scene, start, blocked, finish = null) {
  const queue = [{x:start.x,y:start.y}];
  const previous = new Map([[groundCellKey(start.x,start.y),null]]);
  for (let cursor=0; cursor<queue.length && !(finish && previous.has(finish)); cursor++) {
    const from = queue[cursor];
    for (const [dx,dy] of GROUND_OFFSETS) {
      const x=from.x+dx,y=from.y+dy,key=groundCellKey(x,y);
      if (x<0 || y<0 || x>=scene.width || y>=scene.height || blocked.has(key) || previous.has(key)) continue;
      previous.set(key,groundCellKey(from.x,from.y));
      queue.push({x,y});
    }
  }
  return {previous,cells:queue};
}

// Includes both endpoints, or null when the destination was not reached.
export function groundPathTo(previous, finish) {
  if (!previous.has(finish)) return null;
  const path=[];
  for (let cell=finish; cell!==null; cell=previous.get(cell)) path.push(groundCellFromKey(cell));
  return path.reverse();
}
