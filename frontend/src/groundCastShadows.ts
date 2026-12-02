// Directional cast shadows for the isometric landing (Away Team look).
// Pure geometry: derived only from the canonical blocked cells, so a shadow
// always matches real architecture and never adds terrain or collisions.
// The scene's sun sits at the screen's upper-right, so shadows fall to the
// lower-left, toward the camera and over the plaza: along the grid's +y
// axis (screen vector (-40,+20) per tile).

export type Point = Readonly<{x:number;y:number}>;

export const SHADOW_TILES = 1.35;
export const SHADOW_STEP: Point = Object.freeze({x:-40,y:20});
const project=(x:number,y:number):Point=>({x:440+(x-y)*40,y:52+(x+y)*20});

// Andrew's monotone chain; returns a counter-clockwise hull without repeats.
export function convexHull(points: readonly Point[]): Point[] {
  const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
  if(sorted.length<3)return sorted;
  const cross=(o:Point,a:Point,b:Point)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lower:Point[]=[],upper:Point[]=[];
  for(const p of sorted){
    while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();
    lower.push(p);
  }
  for(const p of [...sorted].reverse()){
    while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0,-1),...upper.slice(0,-1)];
}

// Footprint diamond of one cell swept along the light direction.
export function cellShadowPolygon(x:number,y:number,tiles=SHADOW_TILES):Point[]{
  const c=project(x,y);
  const foot=[{x:c.x,y:c.y-20},{x:c.x+40,y:c.y},{x:c.x,y:c.y+20},{x:c.x-40,y:c.y}];
  const dx=SHADOW_STEP.x*tiles,dy=SHADOW_STEP.y*tiles;
  return convexHull([...foot,...foot.map(p=>({x:p.x+dx,y:p.y+dy}))]);
}

// Only DISCOVERED blocked cells cast a shadow: unknown ground reveals nothing.
// `cutaway` cells are drawn as knee-high isometric curbs (the camera-facing
// south frontage), so a full-length building shadow would be a lie there.
export function groundCastShadows(blocked: readonly Point[], explored: ReadonlySet<string>,
  cutaway: ReadonlySet<string> = new Set()): Array<{key:string;points:Point[]}> {
  return blocked.map(cell=>({cell,key:cell.x+','+cell.y}))
    .filter(({key})=>explored.has(key)&&!cutaway.has(key))
    .map(({cell,key})=>({key,points:cellShadowPolygon(cell.x,cell.y)}));
}

// Officer shadow: a soft ellipse from the feet toward the lower-left,
// rotated to the same screen direction as the building shadows.
export const OFFICER_SHADOW = Object.freeze({cx:-14,cy:17,rx:20,ry:6,rotate:-26.57});
