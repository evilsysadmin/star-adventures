import type {SouthWingSpan} from '../groundSouthIndustrialSpans';

// The south perimeter is one original industrial enclosure, not a pile of
// unrelated per-cell crates. Every span is made exclusively of canonical
// BLOCKED wall cells that have already been explored; no roof may leak an
// unknown wall or create a false walkable bridge. The SVG is entirely passive.
const at=(x:number,y:number)=>({x:440+(x-y)*40,y:52+(x+y)*20});
type Point={x:number;y:number};
// Screen height of the camera-facing south parapet (was a 51px facade).
export const GROUND_FRONT_PARAPET_RISE=7;
type Props={spans:ReadonlyArray<SouthWingSpan>;visible:ReadonlySet<string>};
const point=(x:number,y:number):Point=>({x,y});
const polygon=(coords:ReadonlyArray<Point>)=>
 coords.map((p,i)=>(i?'L':'M')+p.x.toFixed(2)+' '+p.y.toFixed(2)).join(' ')+'Z';
const lerp=(a:Point,b:Point,t:number):Point=>
 point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
const offset=(p:Point,dx:number,dy:number):Point=>point(p.x+dx,p.y+dy);

function ConnectedSouthHangar({span,visible}:{span:SouthWingSpan;visible:ReadonlySet<string>}){
 const count=span.end-span.start+1;
 const start=at(span.start,7),end=at(span.end,7);
 // Isometric CUTAWAY: this run is the camera-facing blocked row in front of
 // walkable floor. A full-height facade here hid that floor and made the
 // plaza read as its roof, so it is drawn as a knee-high industrial parapet
 // on the SAME blocked footprint. It still reads as solid, never as floor.
 const rise=GROUND_FRONT_PARAPET_RISE;
 const a=point(start.x,start.y-20-rise);
 const b=point(end.x+40,end.y-rise);
 const c=point(end.x,end.y+20-rise);
 const d=point(start.x-40,start.y-rise);
 const front=(t:number,drop=0)=>offset(lerp(d,c,t),0,drop);
 const quad=(u:number,v:number,top:number,bottom:number)=>polygon([
  front(u,top),front(v,top),front(v,bottom),front(u,bottom),
 ]);
 const allLit=span.cells.every(k=>visible.has(k));
 const id=span.start+'-to-'+span.end;
 return <g key={id}
  data-testid={'ground-south-industrial-hangar-'+id}
  data-footprint={span.cells.join(' ')}
  data-fog={allLit?'visible':'remembered'}
  data-render-class="front-cutaway-parapet"
  data-hangar-3d-eligible={allLit?'true':'false'}
  pointerEvents="none" aria-hidden="true"
  opacity={allLit?1:.36}>
  <path d={polygon([front(0,rise),front(1,rise),offset(c,8,rise+10),offset(d,-6,rise+10)])}
    fill="#07171c" opacity=".55"/>
  <path d={polygon([b,c,offset(c,0,rise),offset(b,0,rise)])}
    fill="#1e3b43" stroke="#10262d" strokeWidth="2"/>
  <path d={quad(0,1,0,rise)} fill="url(#k47-south-hangar-front)"
    stroke="#132b32" strokeWidth="2"/>
  {Array.from({length:count},(_,i)=>{
    const center=front((i+.5)/count);
    return <g key={i} data-testid={'ground-south-hangar-bay-'+(span.start+i)}>
      <path d={'M'+(center.x-5)+' '+(center.y+1)+'l10 5'}
        stroke="#f1d092" strokeWidth="2.2" strokeLinecap="round" fill="none"/>
    </g>;
  })}
  <path d={polygon([a,b,c,d])} fill="url(#k47-south-hangar-roof)"
    stroke="#c5b58b" strokeWidth="2"/>
  <path d={'M'+d.x+' '+d.y+'L'+c.x+' '+c.y}
    stroke="#e5c48b" strokeWidth="2.4" fill="none"/>
 </g>;
}

export function GroundSouthIndustrialWing({spans,visible}:Props){
 return <g data-testid="ground-south-industrial-wing"
   data-span-count={spans.length} pointerEvents="none" aria-hidden="true">
  <defs>
   <linearGradient id="k47-south-hangar-front" x1="0" y1="0" x2=".12" y2="1">
     <stop stopColor="#6b8781"/>
     <stop offset=".32" stopColor="#4e6c6d"/>
     <stop offset="1" stopColor="#29474f"/>
   </linearGradient>
   <linearGradient id="k47-south-hangar-roof" x1="0" y1="0" x2=".15" y2="1">
     <stop stopColor="#9cafa2"/>
     <stop offset=".48" stopColor="#71887e"/>
     <stop offset="1" stopColor="#416061"/>
   </linearGradient>
   <linearGradient id="k47-south-hangar-window" x1="0" y1="0" x2="0" y2="1">
     <stop stopColor="#87c4b7"/>
     <stop offset=".55" stopColor="#347988"/>
     <stop offset="1" stopColor="#122d3d"/>
   </linearGradient>
   <radialGradient id="k47-south-hangar-amber">
     <stop stopColor="#ffc98a" stopOpacity=".40"/>
     <stop offset="1" stopColor="#ffc98a" stopOpacity="0"/>
   </radialGradient>
   <pattern id="k47-south-hangar-wear" width="33" height="31"
     patternUnits="userSpaceOnUse">
     <path d="M1 3l13 2M21 15l8 -3M3 28l17 -4" fill="none"
       stroke="#132d35" strokeWidth="1.2" opacity=".4"/>
     <path d="M4 19l9 3M23 29l6 -3" fill="none"
       stroke="#dbcda8" strokeWidth=".8" opacity=".33"/>
   </pattern>
  </defs>
  {spans.map(span=><ConnectedSouthHangar key={span.start}
    span={span} visible={visible}/>)}
 </g>;
}
