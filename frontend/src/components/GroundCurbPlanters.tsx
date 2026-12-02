import world from '../../../content/scenes/meridian.json';
import { curbShrubClumps } from '../groundCurbPlanters';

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
  if(!clumps.length)return null;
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
  </g>;
}
