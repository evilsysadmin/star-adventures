// Away Team-style movement legibility: with officers selected and standing,
// show every discovered floor cell they can actually be ordered to. The
// verdict comes from the SAME dry-run order used by the hover preview, so
// the highlight can never promise a move the rules would refuse.
type Point = {x:number;y:number};
type Cell = Point & {key:string};

export function walkableCells(
  cells: readonly Cell[],
  explored: ReadonlySet<string>,
  obstacles: ReadonlySet<string>,
  canReach: (target:Point)=>boolean,
): string[] {
  const out: string[] = [];
  for (const cell of cells) {
    if (!explored.has(cell.key) || obstacles.has(cell.key)) continue;
    if (canReach({x:cell.x, y:cell.y})) out.push(cell.key);
  }
  return out;
}

// Slightly inset diamond: adjacent highlighted cells read as a tiled grid
// on the floor instead of one flat blob.
export const WALKABLE_INSET = .84;
export function insetDiamond(center: Point, halfWidth=40, halfHeight=20, inset=WALKABLE_INSET): string {
  const w = halfWidth*inset, h = halfHeight*inset;
  return 'M'+center.x+','+(center.y-h)+'L'+(center.x+w)+','+center.y+
    'L'+center.x+','+(center.y+h)+'L'+(center.x-w)+','+center.y+'Z';
}
