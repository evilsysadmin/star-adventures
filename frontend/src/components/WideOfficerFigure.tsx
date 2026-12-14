// The same officer art as the K-47 landing: standing picture, walk atlas and
// a vector figure until (or unless) the CDN images are really decoded.
// Presentation only: never owns a position, a route or a pointer target.
import {useEffect,useRef,useState} from 'react';
import {officerIdleArt,officerWalkArt} from '../groundOfficerArt';
import {GROUND_OFFICER_ART_SCALE,GROUND_OFFICER_PLATES} from '../groundSurfaceFrame';
import {WALK_ATLAS,walkFrameAt} from '../tacticalAnimation';
import type {IsoSpriteSide} from '../isoActorFacing';

function useDecoded(url:string|undefined){
 const [ready,setReady]=useState<string|null>(null);
 useEffect(()=>{
   if(!url)return;
   const image=new Image();
   image.onload=()=>setReady(url);
   image.src=url;
   return ()=>{image.onload=null;};
 },[url]);
 return !!url&&ready===url;
}

export function WideOfficerFigure({id,slot,moving,side,label,active}:{
 id:string;slot:number;moving:boolean;side:IsoSpriteSide|null;label:string;active:boolean;
}){
 const idle=officerIdleArt[id],walk=officerWalkArt[id];
 const idleReady=useDecoded(idle),walkReady=useDecoded(walk);
 const [frame,setFrame]=useState(0);
 useEffect(()=>{
   if(!moving||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setFrame(0);return;}
   const started=performance.now();
   const timer=window.setInterval(()=>setFrame(walkFrameAt(performance.now()-started)),1000/WALK_ATLAS.fps);
   return ()=>window.clearInterval(timer);
 },[moving]);
 // Keep the last committed side: vertical steps and arrival do not flip art.
 const lastSide=useRef<IsoSpriteSide|null>(null);
 if(side)lastSide.current=side;
 const mirror=lastSide.current==='left'?'scale(-1 1)':undefined;
 const art=moving&&walkReady?'walk':idleReady?'idle':'proxy';
 // The name sits right above whichever figure is really on screen.
 const plateY=GROUND_OFFICER_PLATES[art==='proxy'?'proxy':'art'].plateY;
 const plate=label.length>1?Math.max(31,label.length*6.4+12):18;
 return <><g data-testid={'wide-officer-art-'+id} data-art={art} pointerEvents="none"
   transform={'translate(0 9) scale('+GROUND_OFFICER_ART_SCALE+') translate(0 -9)'}>
   {art==='proxy'&&<>
     <path d="M-12 3 L-10 -12 Q0 -20 10 -12 L12 3 Q0 10 -12 3Z"
       fill={['#9c6c4e','#607a87','#517c76'][slot%3]} stroke="#bbd0ca" strokeWidth="1.3"/>
     <path d="M-7 -10 L0 -5 7 -10" fill="none" stroke="#ead7ab" strokeWidth="2"/>
     <circle cy="-18" r="8" fill="#d4ae8c" stroke="#e4c4a0" strokeWidth="1.2"/>
     <path d="M-8 -18 Q-7 -30 2 -27 Q9 -25 8 -18 Q1 -23 -8 -18Z" fill="#28373b"/>
   </>}
   {art==='idle'&&<image href={idle} transform={mirror} x="-27" y="-72" width="54" height="80"
     preserveAspectRatio="xMidYMax meet"/>}
   {art==='walk'&&<foreignObject transform={mirror} x="-27" y="-72" width="54" height="80">
     <div aria-hidden="true" style={{width:'100%',height:'100%',
       backgroundImage:'url("'+walk+'")',backgroundRepeat:'no-repeat',
       backgroundSize:(WALK_ATLAS.columns*100)+'% '+(WALK_ATLAS.rows*100)+'%',
       backgroundPosition:(frame%WALK_ATLAS.columns)*50+'% '+Math.floor(frame/WALK_ATLAS.columns)*100+'%'}}/>
   </foreignObject>}
 </g>
 <g pointerEvents="none" data-testid={'wide-officer-name-'+id} transform={'translate(0 '+plateY+')'}>
   <rect x={-plate/2} y="-10" width={plate} height="15" rx="3"
     fill="#0b1e2a" fillOpacity=".92" stroke={active?'#f0ca80':'#659aad'}/>
   <text textAnchor="middle" y="1" fontSize="9" fontWeight="700" fill="#edf4ec">{label}</text>
 </g></>;
}
