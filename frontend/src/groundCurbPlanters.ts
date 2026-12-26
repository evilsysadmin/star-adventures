// Planted curb on the camera-facing south perimeter (Away Team plaza look).
// Pure layout: shrubs grow ONLY on discovered, canonical BLOCKED wall cells of
// the south cutaway row inside the colony, so greenery never pretends a
// walkable tile is blocked, nor a blocked one walkable.

export type PlanterCell = Readonly<{x:number;y:number}>;
export type ShrubClump = Readonly<{cell:string;cx:number;cy:number;r:number;tone:0|1|2}>;

export const CURB_ROW = 7;
export const CURB_TOP_RISE = 7;      // SVG px: matches the cutaway parapet
export const SHRUB_MAX_HEIGHT = 14;  // SVG px above the curb top
const COLONY_MAX_X = 8;
const project=(x:number,y:number)=>({x:440+(x-y)*40,y:52+(x+y)*20});

// A station standing right behind a curb cell (y-1) keeps that cell clear:
// its art overlaps the curb, and hedges there would hide the station's base.
export function curbPlanterCells(walls: readonly PlanterCell[], explored: ReadonlySet<string>,
  stations: readonly PlanterCell[] = []){
  const behind=new Set(stations.map(s=>s.x+','+(s.y+1)));
  return walls.filter(c=>c.y===CURB_ROW&&c.x<=COLONY_MAX_X&&explored.has(c.x+','+c.y)
    &&!behind.has(c.x+','+c.y))
    .map(c=>({x:c.x,y:c.y,key:c.x+','+c.y}));
}

// Three clumps per cell, spaced along the row (+x is screen (40,20)), with a
// deterministic per-cell variation so the hedge never reads as a stamp.
export function curbShrubClumps(walls: readonly PlanterCell[], explored: ReadonlySet<string>,
  stations: readonly PlanterCell[] = []): ShrubClump[] {
  const bench=curbBenchCell(walls,explored,stations)?.key;
  return curbPlanterCells(walls,explored,stations).filter(cell=>cell.key!==bench).flatMap(cell=>{
    const c=project(cell.x,cell.y);
    return [-.3,0,.3].map((t,i)=>{
      const h=(cell.x*31+i*17)%7;
      const r=6+(h%3);
      return {cell:cell.key,cx:c.x+40*t,cy:c.y+20*t-CURB_TOP_RISE-r*.55,
        r,tone:((cell.x+i)%3) as 0|1|2};
    });
  });
}

// Lamp posts stand on the two ENDS of the discovered curb run: thin poles
// frame the plaza (as street lamps do) without hiding the floor behind.
export const LAMP_POLE_HEIGHT = 46; // SVG px above the curb top
export function curbLampCells(walls: readonly PlanterCell[], explored: ReadonlySet<string>,
  stations: readonly PlanterCell[] = []){
  const cells=curbPlanterCells(walls,explored,stations).sort((a,b)=>a.x-b.x);
  if(cells.length<2)return cells;
  return [cells[0],cells[cells.length-1]];
}

// One bench set into the planted curb, facing the plaza, on the inner curb
// cell closest to the middle of the discovered run (never a lamp end). Its
// cell carries no hedge. Needs at least three known curb cells, and never
// sits right beside a station (whose art would bury it).
export const BENCH_SEAT_HEIGHT = 6; // SVG px above the curb top
export function curbBenchCell(walls: readonly PlanterCell[], explored: ReadonlySet<string>,
  stations: readonly PlanterCell[] = []){
  const cells=curbPlanterCells(walls,explored,stations).sort((a,b)=>a.x-b.x);
  if(cells.length<3)return null;
  // Not beside a station's cleared curb cell: its base, label and shadow
  // spill over the neighbours and would bury the bench.
  const cleared=new Set(stations.map(s=>s.x+','+(s.y+1)));
  const inner=cells.slice(1,-1).filter(c=>!cleared.has((c.x-1)+','+c.y)&&!cleared.has((c.x+1)+','+c.y));
  if(!inner.length)return null;
  const middle=(cells[0].x+cells[cells.length-1].x)/2;
  return inner.reduce((best,c)=>Math.abs(c.x-middle)<Math.abs(best.x-middle)?c:best);
}

// Screen geometry of the bench: seat and low backrest along the row (u),
// shallow across it (v, toward the camera). Pure, so tests can bound it.
export function curbBenchShape(cell: PlanterCell){
  const c=project(cell.x,cell.y);
  const lift=CURB_TOP_RISE+BENCH_SEAT_HEIGHT;
  const at=(a:number,b:number,up=0)=>({x:c.x+40*a-40*b,y:c.y+20*a+20*b-lift-up});
  const quad=(pts:{x:number;y:number}[])=>pts.map((p,i)=>(i?'L':'M')+p.x.toFixed(1)+' '+p.y.toFixed(1)).join(' ')+'Z';
  return {
    seat:quad([at(-.3,-.12),at(.3,-.12),at(.3,.1),at(-.3,.1)]),
    seatFront:quad([at(-.3,-.12),at(.3,-.12),at(.3,-.12,-2.5),at(-.3,-.12,-2.5)]),
    back:quad([at(-.3,.1),at(.3,.1),at(.3,.1,7),at(-.3,.1,7)]),
    legs:[at(-.25,-.1),at(.25,-.1)].map(p=>'M'+p.x.toFixed(1)+' '+p.y.toFixed(1)+'v'+BENCH_SEAT_HEIGHT).join(''),
    top:Math.min(at(-.3,.1,7).y,at(.3,.1,7).y,at(-.3,-.12).y),
  };
}
