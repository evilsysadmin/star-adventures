import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import r2Assets from '../assets/r2-assets-manifest.json';
import type { CombatLogEvent } from '../groundCombatSession';
import { GROUND_ISO_X, GROUND_ISO_Y, GROUND_TILE_HALF_WIDTH, GROUND_TILE_HALF_HEIGHT, GROUND_OFFICER_ART_SCALE } from '../groundSurfaceFrame';
import { SHOT_DURATION_MS } from '../isoFirePlayback';
import './groundShotEffects.css';

type Actor={id:string;x:number;y:number};
type Point={x:number;y:number};
type Shot={id:number;shooter:string;target:string;enemy:boolean;from:Point;to:Point;lethal:boolean;damage:number;delay:number};
const project=({x,y}:Actor):Point=>({
  x:GROUND_ISO_X+(x-y)*GROUND_TILE_HALF_WIDTH,
  y:GROUND_ISO_Y+(x+y)*GROUND_TILE_HALF_HEIGHT,
});
const femaleFire=r2Assets.assets['starAdventures.tactical.officerFemaleFireV1'].url;
const maleFire=r2Assets.assets['starAdventures.tactical.officerMaleFireV1'].url;
const hostileArt:Record<string,string>={
  aegis:r2Assets.assets['starAdventures.tactical.aegisRaiderIdleV1'].url,
  veil:r2Assets.assets['starAdventures.tactical.veilAgentIdleV1'].url,
};

// The journal is authoritative. A mount (including F5) observes existing
// events without playing them; only newly committed events create effects.
export function useGroundShotPlayback(events:readonly CombatLogEvent[]|undefined,
  officers:readonly Actor[],hostiles:readonly Actor[]){
  const seen=useRef(events?.length??0);
  const serial=useRef(0);
  const timers=useRef(new Set<number>());
  const [shots,setShots]=useState<Shot[]>([]);
  useEffect(()=>{
    const active=timers.current;
    return ()=>{for(const timer of active)window.clearTimeout(timer);active.clear();};
  },[]);
  useLayoutEffect(()=>{
    const count=events?.length??0;
    if(count<seen.current){
      seen.current=count;
      for(const timer of timers.current)window.clearTimeout(timer);
      timers.current.clear();setShots([]);return;
    }
    if(!events||count===seen.current)return;
    const fresh=events.slice(seen.current);seen.current=count;
    const next:Shot[]=[];
    for(const event of fresh){
      if(event.type!=='fire'&&event.type!=='hostile-fire')continue;
      const officer=officers.find(actor=>actor.id===event.officer);
      const hostile=hostiles.find(actor=>actor.id===event.hostile);
      if(!officer||!hostile)continue;
      const enemy=event.type==='hostile-fire';
      const source=enemy?hostile:officer,target=enemy?officer:hostile;
      next.push({id:++serial.current,shooter:source.id,target:target.id,enemy,
        from:project(source),to:project(target),lethal:event.remainingHp===0,
        damage:enemy?1:event.damage??0,delay:next.length*240});
    }
    if(!next.length)return;
    setShots(previous=>[...previous,...next]);
    for(const shot of next){
      const timer=window.setTimeout(()=>{
        timers.current.delete(timer);
        setShots(previous=>previous.filter(item=>item.id!==shot.id));
      },SHOT_DURATION_MS+shot.delay);
      timers.current.add(timer);
    }
  },[events,officers,hostiles]);
  return shots;
}

// Never hide the original idle/proxy pose until the actual atlas is loaded.
export function useGroundFireAssets(){
  const [ready,setReady]=useState<Set<string>>(()=>new Set());
  useEffect(()=>{
    let active=true;
    const images=[femaleFire,maleFire].map(url=>{
      const img=new Image();img.onload=()=>{if(active)setReady(previous=>new Set(previous).add(url));};
      img.src=url;return img;
    });
    return ()=>{active=false;for(const img of images)img.onload=null;};
  },[]);
  return (id:string)=>{
    const url=id==='venn'||id==='mira'?femaleFire:maleFire;
    return ready.has(url)?url:null;
  };
}

export function GroundFirePose({url,left,officer}:{url:string;left:boolean;officer:string}){
  return <foreignObject data-testid={'ground-officer-fire-'+officer}
    x="-27" y="-72" width="54" height="80" pointerEvents="none"
    transform={left?'scale(-1 1)':undefined}>
    <div aria-hidden="true" className="ground-fire-atlas" style={{backgroundImage:'url("'+url+'")'}}/>
  </foreignObject>;
}

// Same provisional pose as the end of the fall, now at the authoritative
// death cell. A small passive silhouette survives an unavailable CDN.
export function GroundFallenContact({contact}:{contact:Actor}){
  const point=project(contact),url=hostileArt[contact.id];
  return <g data-testid={'ground-fallen-contact-'+contact.id}
    data-grid-x={contact.x} data-grid-y={contact.y} pointerEvents="none"
    transform={'translate('+point.x+' '+point.y+')'}>
    <ellipse cx="-18" cy="8" rx="26" ry="7" fill="#08171c" opacity=".55"/>
    <g className="ground-shot-body-rest">
      <g transform={'translate(0 9) scale('+GROUND_OFFICER_ART_SCALE+') translate(0 -9)'}>
        <path d="M-9 2L-10 -25Q-12 -40 0 -43Q12 -40 10 -25L9 2Z" fill="#414b4b" stroke="#71817b"/>
        <circle cy="-49" r="9" fill="#525f5c"/>
        {url&&<foreignObject x="-27" y="-72" width="54" height="80">
          <div className="ground-shot-hostile-pose" style={{backgroundImage:'url("'+url+'")'}}/>
        </foreignObject>}
      </g>
    </g>
  </g>;
}

export function GroundShotEffects({shots}:{shots:readonly Shot[]}){
  return <g pointerEvents="none" aria-hidden="true">
    {shots.map(shot=>{
      const x=shot.from.x,y=shot.from.y-22,tx=shot.to.x,ty=shot.to.y-20;
      const dx=tx-x,dy=ty-y,length=Math.hypot(dx,dy)||1;
      const sx=x+dx/length*10,sy=y+dy/length*10;
      const color=shot.enemy?'#ff8b67':'#93f1ff';
      const url=hostileArt[shot.target];
      return <g key={shot.id} data-testid="ground-shot-effect" data-shooter={shot.shooter}
        data-target={shot.target} data-lethal={String(shot.lethal)} pointerEvents="none">
        <g className="ground-shot-timeline" style={{animationDelay:shot.delay+'ms'}}>
          {shot.lethal&&!shot.enemy&&url&&<g transform={'translate('+shot.to.x+' '+shot.to.y+')'}>
            <g data-testid="ground-shot-fallen" className="ground-shot-fall" style={{animationDelay:shot.delay+'ms'}}>
              <g transform={'translate(0 9) scale('+GROUND_OFFICER_ART_SCALE+') translate(0 -9)'}>
                <foreignObject x="-27" y="-72" width="54" height="80">
                  <div className="ground-shot-hostile-pose" style={{backgroundImage:'url("'+url+'")'}}/>
                </foreignObject>
              </g>
            </g>
          </g>}
          <circle className="ground-shot-muzzle" cx={sx} cy={sy} r="5" fill={color}
            style={{animationDelay:shot.delay+'ms'}}/>
          <g data-testid="ground-shot-tracer" className="ground-shot-tracer"
            style={{animationDelay:shot.delay+'ms'}}>
            <line x1={sx} y1={sy} x2={tx} y2={ty} pathLength="1" stroke={color} strokeWidth="7" strokeOpacity=".35" strokeLinecap="round"/>
            <line x1={sx} y1={sy} x2={tx} y2={ty} pathLength="1" stroke="#effcff" strokeWidth="2.8" strokeLinecap="round"/>
          </g>
          <g transform={'translate('+tx+' '+ty+')'}>
            <g className="ground-shot-impact" style={{animationDelay:(shot.delay+240)+'ms'}}>
              <circle r="12" fill="none" stroke={color} strokeWidth="2"/>
              <path d="M-8 -8L8 8M-8 8L8 -8M-12 0H12M0 -12V12" stroke={color} strokeWidth="1.5"/>
              <text y="-15" textAnchor="middle" fill="#fff1d2" fontSize="13" fontWeight="bold"
                stroke="#101c23" strokeWidth="2" paintOrder="stroke">{'−'+shot.damage+(shot.lethal?' · ABATIDO':'')}</text>
            </g>
          </g>
        </g>
      </g>;
    })}
  </g>;
}
