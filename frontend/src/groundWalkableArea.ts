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

// Same verdicts as walkableCells, for checks that cost several ms each
// (classic multi-officer formations): evaluated in short time slices so the
// page never freezes, and reported once COMPLETE — a half-computed grid
// would read as "you can't go there". Returns a cancel function.
export function walkableCellsSliced(
  cells: readonly Cell[],
  explored: ReadonlySet<string>,
  obstacles: ReadonlySet<string>,
  canReach: (target:Point)=>boolean,
  done: (cells:string[])=>void,
  {budgetMs = 8, schedule = (run:()=>void)=>{ const id = setTimeout(run, 0); return ()=>clearTimeout(id); },
   now = ()=>performance.now()}: {budgetMs?:number; schedule?:(run:()=>void)=>()=>void; now?:()=>number} = {},
): ()=>void {
  const queue = cells.filter(cell => explored.has(cell.key) && !obstacles.has(cell.key));
  const out: string[] = [];
  let index = 0, cancelled = false, cancelTimer = ()=>{};
  const step = () => {
    if (cancelled) return;
    const start = now();
    while (index < queue.length && now() - start < budgetMs) {
      const cell = queue[index++];
      if (canReach({x:cell.x, y:cell.y})) out.push(cell.key);
    }
    if (index < queue.length) cancelTimer = schedule(step);
    else done(out);
  };
  cancelTimer = schedule(step);
  return () => { cancelled = true; cancelTimer(); };
}
