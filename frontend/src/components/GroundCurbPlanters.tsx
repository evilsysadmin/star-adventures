import world from '../../../content/scenes/meridian.json';
import { curbShrubClumps, curbLampCells, curbBenchCell, curbBenchShape, CURB_TOP_RISE, LAMP_POLE_HEIGHT } from '../groundCurbPlanters';

const walls = world.scenes.surface.walls;
const stations = world.scenes.surface.objects;
const TONES = [
  {base:'#1f3b25',mid:'#3f6b3a',light:'#7fa05a'},
  {base:'#23402c',mid:'#4d7744',light:'#93b06a'},
  {base:'#1c3524',mid:'#35603a',light:'#6f9455'},
] as const;

// Low hedges on the south cutaway curb: purely presentational, never a
// pick target, faded like every other remembered (out of sight) structure.
export function GroundCurbPlanters({explored,visible}:
  {explored:ReadonlySet<string>;visible:ReadonlySet<string>}){
  const clumps=curbShrubClumps(walls,explored,stations);
  const lamps=curbLampCells(walls,explored,stations);
  const bench=curbBenchCell(walls,explored,stations);
  if(!clumps.length&&!lamps.length)return null;
  return <g data-testid="ground-curb-planters" pointerEvents="none" aria-hidden="true">
    {clumps.map((c,i)=>{
      const tone=TONES[c.tone];
      return <g key={i} data-planter-cell={c.cell}
        data-fog={visible.has(c.cell)?'visible':'remembered'}
        opacity={visible.has(c.cell)?1:.36}>
        <ellipse cx={c.cx} cy={c.cy+c.r*.5} rx={c.r*1.25} ry={c.r*.55} fill="#0b1a14" opacity=".45"/>
        <ellipse cx={c.cx} cy={c.cy} rx={c.r*1.15} ry={c.r*.8} fill={tone.base}/>
        <ellipse cx={c.cx-c.r*.35} cy={c.cy-c.r*.3} rx={c.r*.7} ry={c.r*.55} fill={tone.mid}/>
        <ellipse cx={c.cx+c.r*.4} cy={c.cy-c.r*.2} rx={c.r*.6} ry={c.r*.5} fill={tone.mid}/>
        <ellipse cx={c.cx-c.r*.2} cy={c.cy-c.r*.6} rx={c.r*.38} ry={c.r*.26} fill={tone.light} opacity=".8"/>
      </g>;
    })}
    {bench&&(()=>{const shape=curbBenchShape(bench),lit=visible.has(bench.key);
      return <g data-curb-bench-cell={bench.key} data-fog={lit?'visible':'remembered'}
        opacity={lit?1:.36}>
        <path d={shape.legs} stroke="#1b2a2e" strokeWidth="2"/>
        <path d={shape.back} fill="#7c6a4f" stroke="#3a2f22" strokeWidth=".8"/>
        <path d={shape.seat} fill="#a98d63" stroke="#4a3b29" strokeWidth=".8"/>
        <path d={shape.seatFront} fill="#6b583e"/>
      </g>;})()}
    {lamps.map(cell=>{
      const x=440+(cell.x-cell.y)*40,base=52+(cell.x+cell.y)*20-CURB_TOP_RISE;
      const top=base-LAMP_POLE_HEIGHT,lit=visible.has(cell.key);
      return <g key={'lamp-'+cell.key} data-curb-lamp-cell={cell.key}
        data-fog={lit?'visible':'remembered'} opacity={lit?1:.36}>
        <ellipse cx={x} cy={base+1} rx="6" ry="3" fill="#0b1a14" opacity=".5"/>
        <path d={'M'+(x-3)+' '+base+'h6l-1.4 -4h-3.2z'} fill="#2c3f45" stroke="#8ea4a0" strokeWidth=".8"/>
        <path d={'M'+x+' '+(base-4)+'V'+(top+4)} stroke="#203238" strokeWidth="3.2"/>
        <path d={'M'+(x-.6)+' '+(base-4)+'V'+(top+4)} stroke="#9fb1aa" strokeWidth=".9" opacity=".7"/>
        <ellipse cx={x} cy={top+2} rx="10" ry="6" fill="#f3d79a" opacity={lit?.22:0}/>
        <path d={'M'+(x-6)+' '+(top+4)+'l6 -5 6 5z'} fill="#33464b" stroke="#c9b07a" strokeWidth=".9"/>
        <rect x={x-3} y={top+4} width="6" height="3.5" rx="1" fill="#fbe2a6"/>
      </g>;
    })}
  </g>;
}
