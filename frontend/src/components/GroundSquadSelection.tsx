
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { pushEscapeLayer } from '../escapeLayer';
import world from '../../../content/scenes/meridian.json';
import r2Assets from '../assets/r2-assets-manifest.json';
import { officerIdleArt, officerWalkArt } from '../groundOfficerArt';
import { GroundPlanetBackdrop as PlanetBackdropLayer, GroundWildSectorScenery as WildSectorLayer } from './GroundOutpostScenery';
import { GroundColonyWalls as ColonyWallsLayer, GroundColonyStations } from './GroundColonyArchitecture';
import { GroundColonyFloor as ColonyFloorLayer, GroundColonyFixtures as ColonyFixturesLayer } from './GroundColonyDressing';
import { GroundLandingCourt3D as LandingCourtLayer } from './GroundLandingCourt3D';
import { GroundRescueBayDeck as RescueBayDeckLayer } from './GroundRescueBayDeck';
import { groundSurfaceFrame, groundFollowCameraHeight, GROUND_FULL_SURFACE_HEIGHT, GROUND_OFFICER_ART_SCALE, GROUND_OFFICER_PLATES, GROUND_COMPACT_HUD_INSET } from '../groundSurfaceFrame';
import { groundObjectiveEdge } from '../groundObjectiveEdge';
import { visibleGroundNameplates } from '../groundNameplateLayout';
import { GroundArchiveVolume3D as ArchiveVolumeLayer } from './GroundArchiveVolume3D';
import { GroundCurbPlanters as CurbPlantersLayer } from './GroundCurbPlanters';
import { useStableCellSet } from '../stableCellSet';
import { walkableCells, walkableCellsSliced, insetDiamond } from '../groundWalkableArea';
import { GroundCrewPortrait } from './GroundCrewPortrait';
import { groundRealtimeMoveNotice, groundMoveTargetLabel } from '../groundMoveNotice';
import { groundRoutePreviews } from '../groundRoutePreview';
import { officerRouteStepAt, reconcileWalkStarts, realtimeOfficerFrame } from '../isoOfficerAnimation';
import { WALK_ATLAS } from '../tacticalAnimation';
import { groundCastShadows, OFFICER_SHADOW } from '../groundCastShadows';
import { SOUTH_FACTORY_ROW } from '../groundSouthIndustrialSpans';
import { isoSpriteSideFromPoints, retainIsoSpriteSides, type IsoSpriteSide } from '../isoActorFacing';
import { startAwayTeam } from '../../../src/awayTeam.mjs';
import { OFFICERS } from '../../../src/crew.mjs';
import { orderGroundOfficersByDepth } from '../../../src/groundIsoDepth.mjs';
import { groundFogOfWar, groundVisionCells } from '../../../src/groundFogOfWar.mjs';
import { groundRealtimeStationApproach } from '../../../src/groundRealtimeWorld.mjs';
import { groundContextAction } from '../../../src/groundContextAction.mjs';
import { SHOT_REASONS, type CombatLogEvent } from '../groundCombatSession';
import { GROUND_STANCES, groundCombatGear, groundNoticeCells } from '../../../src/groundCombat.mjs';
import { groundStanceBeats } from '../../../src/groundStance.mjs';
import { groundScannerReadings } from '../../../src/groundScanner.mjs';
import { playAcceptedTacticalShot } from '../isoTacticalShotAudio';
import { playGameCue } from '../gameAudio';
import { GroundShotEffects, GroundFirePose, GroundFallenContact, useGroundShotPlayback, useGroundFireAssets } from './GroundShotEffects';
import { groundRealtimeGroupFrame } from '../../../src/groundRealtimeGroupFrame.mjs';
import type { GroundSnapshot } from '../groundSquadSession';
import { isSelectionDrag, selectOfficer, selectOfficerRectangle } from '../../../src/tacticalSelection.mjs';
import { GroundLootPanel, type GroundLootItem } from './GroundLootPanel';
import { GroundTruceTerms, type GroundTruceTermsView } from './GroundTruceTerms';
export type { GroundTruceTermsView };
export type GroundCacheView = {
  id:string; label:string; x:number; y:number; detectedBy:string;
  recovered:(officerId:string)=>readonly GroundLootItem[];
  preview:(officerId:string)=>{ok:boolean;reason?:string;items:readonly GroundLootItem[]};
  take:(officerId:string,items:readonly string[])=>boolean;
};
import './groundSquadSelection.css';

type Officer = { id: string; name: string };
type Point = { x: number; y: number };
// halted: a contact noticed a walker on the way and every walker stopped there.
// heard: the contacts that only heard the team, and now watch (roadmap step 6).
type GroundMoveResult = boolean | { moved: boolean; walks: Array<{officerId: string; path: Point[]}>; halted?: boolean; heard?: string[] };
type WalkSession = {officerId:string; path:Point[]; started:number};
type WalkPose = {officerId:string; x:number; y:number; gridX:number; gridY:number; frame:number; side:IsoSpriteSide|null};
type Gesture = { startedAt:number; pointerId: number; start: Point; target: string | null; tile: string | null; additive: boolean; dragged: boolean };
// Stable roster-slot signatures (never painter order or selection order).
// Distinct dash patterns supplement color; reuse the existing crew border.
const routeSignatures=[
  {color:'#e8ca82',dash:'5 5'},
  {color:'#8dd9e9',dash:'9 4'},
  {color:'#d8b4f2',dash:'2 5'},
] as const;
const routeSignature=(slot:number)=>routeSignatures[slot]??routeSignatures[0];
const scene = world.scenes.surface;
const tile = (col: number, row: number): Point => ({ x: 440 + (col - row) * 40, y: 52 + (col + row) * 20 });
const tileShape = (col: number, row: number) => {
  const { x, y } = tile(col, row);
  return [x + ',' + (y - 20), (x + 40) + ',' + y, x + ',' + (y + 20), (x - 40) + ',' + y].join(' ');
};
// Authored hostile contacts stand on real floor and block movement exactly
// like the engine's blockingTiles(); they are drawn only while in sight.
export type SurfaceHostile = {id:string; label:string; x:number; y:number; heading:string; hp?:number; alerted?:boolean};
// The team's postures, in the order the dock cycles them.
const STANCE_TEXT:Record<string,{label:string;name:string}>={
  walk:{label:'Andar',name:'andando'},
  crawl:{label:'Sigilo',name:'agachado'},
  run:{label:'Correr',name:'corriendo'},
};
const NEXT_STANCE:Record<string,string>={walk:'crawl',crawl:'run',run:'walk'};
/** What a posture costs and risks, from the same rules the orders use. */
function stanceRule(stance:string){
  const rule=(GROUND_STANCES as Record<string,{cellsPerBeat:number;hearing:number;sight:number}>)[stance];
  return rule.cellsPerBeat+' casillas por turno; '+
    (rule.hearing?'lo oyen a '+rule.hearing+(rule.hearing===1?' casilla':' casillas'):'nadie lo oye')+
    ' y lo ven a '+rule.sight;
}
const surfaceHostiles: readonly SurfaceHostile[] = (scene as {hostiles?:SurfaceHostile[]}).hostiles ?? [];
const NO_CACHES: readonly GroundCacheView[] = [];
// In-place turn-based combat on this same board (src/groundCombat.mjs).
// FirstPersonView owns the rules and the journal; this view only presents
// the encounter and turns clicks into the same engine commands.
export type GroundCombatCommand =
  | {type:'fire';officer:string;hostile:string}
  | {type:'parley';officer:string}
  | {type:'treat';officer:string;target:string}
  | {type:'end-turn'}
  | {type:'loot';officer:string;hostile:string;item:string};
export type GroundSalvageView = {
  officers:readonly {id:string;hp:number}[];
  loot:(officerId:string,hostileId:string)=>{ok:boolean;reason?:string;items:readonly GroundLootItem[]};
  recovered:(officerId:string)=>readonly GroundLootItem[];
  take:(officerId:string,hostileId:string,item:string)=>boolean;
  takeAll:(officerId:string,hostileId:string,items:readonly string[])=>boolean;
};
export type GroundCombatView = {
  phase:'squad'|'victory'|'truce'|'defeat'; round:number;
  officers: readonly {id:string;hp:number;ap:number}[];
  maxHp:number;
  // Officer cells now, and every cell walked since contact (fog memory).
  sight:{now:readonly Point[];trail:readonly Point[]};
  log: readonly string[];
  events: readonly CombatLogEvent[];
  shot:(officerId:string,hostileId:string)=>{ok:boolean;damage?:number;remainingHp?:number;reason?:string;carbine?:boolean};
  /** Officer carrying the Aegis pulse carbine in this encounter, if any. */
  carbine?:string|null;
  parley:(officerId:string)=>{ok:boolean;radio?:boolean;reason?:string};
  treatTarget:(officerId:string)=>string|null;
  loot:(officerId:string,hostileId:string)=>{ok:boolean;reason?:string;items:readonly GroundLootItem[]};
  recovered:(officerId:string)=>readonly GroundLootItem[];
  command:(command:GroundCombatCommand)=>boolean;
  finish:()=>void;
  retry:()=>void;
};
const hostileIdleArt: Record<string,string> = {
  aegis: r2Assets.assets['starAdventures.tactical.aegisRaiderIdleV1'].url,
  veil: r2Assets.assets['starAdventures.tactical.veilAgentIdleV1'].url,
};
const HOSTILE_STEP: Record<string,Point> = {N:{x:0,y:-1},E:{x:1,y:0},S:{x:0,y:1},W:{x:-1,y:0}};
// Terrain only: contacts never repaint the floor they stand on.
const wallCells = new Set(scene.walls.map(cell => cell.x + ',' + cell.y));
const shadowCasters=[...scene.walls,...scene.objects].map(cell=>({x:cell.x,y:cell.y}));
// The camera-facing south perimeter is drawn as a knee-high cutaway curb.
const southCutaway=new Set(scene.walls.filter(cell=>cell.y===SOUTH_FACTORY_ROW).map(cell=>cell.x+','+cell.y));
// Stations and transition objects are not ordinary walkable floor either.
// Keep the presentation-only camera survey aligned with the real route map.
const cameraObstacles = new Set([...scene.walls,...scene.objects,...surfaceHostiles]
  .map(cell=>cell.x+','+cell.y));
// Canonical cell polygons remain the *only* pointer targets. Original
// per-cell terrain palettes made the colony resemble a checkerboard even
// after the undiscoved-fog treatment; material shading is now world-space.
const floorMaterial=(cell:{x:number;y:number;key:string})=>
  wallCells.has(cell.key) ? 'url(#ground-continuous-wallstone)'
    : cell.x>=9||cell.y>=8 ? 'url(#ground-continuous-outside)'
    : 'url(#ground-continuous-colony)';
const cellPath=(cell:{x:number;y:number})=>
  'M'+tileShape(cell.x,cell.y).replaceAll(' ','L')+'Z';
// Realtime destinations may be sub-cell points; grid ones stay integers.
const cellLabel=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(1);
const sceneTiles = Array.from({ length: scene.height }, (_, y) =>
  Array.from({ length: scene.width }, (_, x) => ({ x, y, key: x + ',' + y }))).flat();


// Map layers depend only on the fog sets (kept identity-stable below), so
// they skip re-rendering on the ~60 walk animation frames per second in
// which the walker has not crossed into a new tile.
const GroundPlanetBackdrop=memo(PlanetBackdropLayer);
const GroundWildSectorScenery=memo(WildSectorLayer);
const GroundColonyWalls=memo(ColonyWallsLayer);
const GroundColonyFloor=memo(ColonyFloorLayer);
const GroundColonyFixtures=memo(ColonyFixturesLayer);
const GroundLandingCourt3D=memo(LandingCourtLayer);
const GroundRescueBayDeck=memo(RescueBayDeckLayer);
const GroundArchiveVolume3D=memo(ArchiveVolumeLayer);
const GroundCurbPlanters=memo(CurbPlantersLayer);
// The 216 canonical tiles never change: build their elements once.
const STATIC_GROUND_TILES=<>
  {(['colony','outside'] as const).map(area=><path key={area}
    data-testid={'ground-continuous-floor-'+area}
    d={sceneTiles.filter(cell=>!wallCells.has(cell.key)&&
       (area==='outside' ? cell.x>=9||cell.y>=8
         : cell.x<9&&cell.y<8)).map(cellPath).join(' ')}
    fill={area==='outside'
      ? 'url(#ground-continuous-outside)'
      : 'url(#ground-continuous-colony)'}
    pointerEvents="none" aria-hidden="true"/>)}
  {sceneTiles.map(cell => <polygon key={cell.key}
    data-cell-id={cell.key} data-ground-material={wallCells.has(cell.key)
      ? 'wallstone' : cell.x>=9||cell.y>=8 ? 'outside' : 'colony'}
    points={tileShape(cell.x, cell.y)}
    fill={floorMaterial(cell)}
    stroke="#b4c4ae" strokeOpacity=".025" strokeWidth=".8" />)}
</>;

export function GroundSquadSelection({
  squad, position, officers, snapshot, onMove, previewMove, reachableMove, onInspectProbe, onAssistCivilians, onPerimeterContact, onRecoverArchive, fieldGear=[], truceTerms=null, caches=NO_CACHES, onEmergencyReturn, onReturnTransport, allowWholeMove, realtime=false, realtimeFog=null, realtimeMovingIds=[], onRealtimeStop, onWait, stance, onStance, onRealtimeToggle, disabled: externalDisabled = false,
  hostiles=surfaceHostiles, patrolNext=[], fallenContacts=[], combat=null, salvage=null, mapWorld=world, missionTargetId=null,
}: {
  squad: Officer[];
  position: { x: number; y: number };
  officers: Array<{id: string; x: number; y: number; heading: string; route?: readonly Point[]}>;
  snapshot: GroundSnapshot;
  onMove: (target: Point, selection: string[], append?:boolean) => GroundMoveResult;
  // Dry run of onMove (same rules, nothing committed) for hover feedback.
  previewMove?: (target: Point, selection: string[]) => {ok:boolean;paths:Point[][]};
  // Same verdicts as previewMove for a whole selection at once, when cheap.
  reachableMove?: (selection: string[]) => ReadonlySet<string> | null;
  onInspectProbe: (officerId: string) => string;
  onAssistCivilians: (officerId: string) => string;
  onPerimeterContact: (officerId: string) => string;
  onRecoverArchive?: (officerId:string)=>string;
  // Identified devices aboard that change a field interaction.
  fieldGear?: readonly string[];
  truceTerms?: GroundTruceTermsView|null;
  // Hidden caches already detected on this landing.
  caches?: readonly GroundCacheView[];
  /** Spends the Aegis energy cell and beams the team up; returns the notice. */
  onEmergencyReturn?: () => string;
  onReturnTransport?: (officerId:string)=>string;
  allowWholeMove: boolean;
  realtime?: boolean;
  realtimeFog?: {visible:ReadonlySet<string>;explored:ReadonlySet<string>}|null;
  realtimeMovingIds?: string[];
  onRealtimeStop?:(ids:string[])=>boolean;
  /** Hold position for one patrol beat (turn-based exploration only). */
  onWait?:()=>boolean;
  /** The team's posture while patrols walk the map; absent when time does not matter. */
  stance?:string;
  onStance?:(stance:string)=>boolean;
  onRealtimeToggle?:()=>void;
  disabled?: boolean;
  // Contacts still on the map (authored, or none once an encounter ends).
  hostiles?: readonly SurfaceHostile[];
  /** The next pose of each patrolling contact, while exploring. */
  patrolNext?: ReadonlyArray<{id:string; x:number; y:number; heading:string}>;
  fallenContacts?: readonly SurfaceHostile[];
  combat?: GroundCombatView|null;
  salvage?: GroundSalvageView|null;
  missionTargetId?: string|null;
  // The world the saved squad journal replays in (clear after an encounter).
  mapWorld?: unknown;
}) {
  const settling=combat?.phase==='victory'||combat?.phase==='truce';
  const disabled=externalDisabled||settling;
  // During combat the encounter's live contacts are authoritative.
  const liveHostiles=combat?hostiles.filter(hostile=>(hostile.hp??1)>0):hostiles;
  const hostilesKey=liveHostiles.map(h=>h.id+':'+h.x+':'+h.y+':'+h.heading+':'+(h.hp??'')+(h.alerted?':alerted':'')).join('|');
  const shotPlayback=useGroundShotPlayback(combat?.events,officers,hostiles);
  const fireAssets=useGroundFireAssets();
  const hostileAt=useMemo(()=>new Map(liveHostiles.map(hostile=>[hostile.x+','+hostile.y,hostile])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hostilesKey]);
  // Same call signs as the combat log (crew id, capitalised).
  const officerName=(id:string)=>id.charAt(0).toUpperCase()+id.slice(1);
  // Every sprite has a validated, replayed cell; the classic FPS position is separate.
  const units = squad.map(officer => {
    const location = officers.find(unit => unit.id === officer.id);
    const gridX = location?.x ?? position.x;
    const gridY = location?.y ?? position.y;
    const nextWaypoint=location?.route?.[0];
    const routeSide=realtime&&realtimeMovingIds.includes(officer.id)&&nextWaypoint
      ? isoSpriteSideFromPoints({x:gridX,y:gridY},nextWaypoint) : null;
    return {...officer, gridX, gridY, heading: location?.heading ?? 'N',
      routeSide, ...tile(gridX, gridY)};
  });
  // Remember only committed lateral facing within this realtime view.
  // A stable key avoids a state update on every fractional position tick.
  const facingKey=JSON.stringify(realtime?units.map(unit=>[unit.id,unit.routeSide]):[]);
  const [lastFacing,setLastFacing]=useState<ReadonlyMap<string,IsoSpriteSide>>(()=>new Map());
  useLayoutEffect(()=>{
    const samples=JSON.parse(facingKey) as [string,IsoSpriteSide|null][];
    setLastFacing(previous=>retainIsoSpriteSides(previous,samples));
  },[facingKey]);
  const [selected, setSelected] = useState<string[]>(() => squad[0] ? [squad[0].id] : []);
  // Draw vector proxies until each CDN image is actually decoded. An R2
  // outage must not make an officer invisible or change picking/positions.
  const [readyArt, setReadyArt] = useState<Set<string>>(() => new Set());
  const [readyWalk, setReadyWalk] = useState<Set<string>>(() => new Set());
  const rosterKey = squad.map(officer=>officer.id).join('|');
  // Terrain memory comes from the accepted command replay, not a second
  // browser storage key that could diverge from the saved squad history.
  const fog = useMemo(() => groundFogOfWar(mapWorld,
    {...startAwayTeam(),squad:squad.map(officer=>officer.id)},snapshot),
    [snapshot,rosterKey,mapWorld]);
  useEffect(()=>{
    // Browser-side preload avoids adding invisible SVG geometry that would
    // enlarge clickable officer bounds or make Playwright select the wrong tile.
    let active=true;
    const images=squad.map(officer=>{
      const url=officerWalkArt[officer.id];
      if(!url)return null;
      const img=new Image();
      img.onload=()=>{if(active)setReadyWalk(prev=>new Set(prev).add(officer.id));};
      img.onerror=()=>{if(active)setReadyWalk(prev=>{
        if(!prev.has(officer.id))return prev;
        const next=new Set(prev);next.delete(officer.id);return next;
      });};
      img.src=url;
      return img;
    });
    return ()=>{active=false;images.forEach(img=>{
      if(img){img.onload=null;img.onerror=null;}
    });};
  // Only a change of deployed officer IDs requires fresh atlas preloads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[rosterKey]);
  // Each real moving officer has its own elapsed-time clip. Reversing or
  // retargeting a route must not reverse/freeze the atlas animation.
  const realtimeWalkKey = realtime ? [...new Set(realtimeMovingIds)].sort().join('|') : '';
  const walkStarts = useRef<ReadonlyMap<string, number>>(new Map());
  const [realtimeWalkFrames, setRealtimeWalkFrames] = useState<Record<string,number>>({});
  useEffect(()=>{
    const ids = realtimeWalkKey ? realtimeWalkKey.split('|') : [];
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    walkStarts.current = reconcileWalkStarts(walkStarts.current, ids, performance.now());
    const tick = ()=>{
      const now = performance.now();
      setRealtimeWalkFrames(Object.fromEntries(ids.map(id=>[
        id,realtimeOfficerFrame(id,walkStarts.current,now,!media.matches),
      ])));
    };
    let timer: number | undefined;
    const schedule = ()=>{
      if(timer!==undefined)window.clearInterval(timer);
      timer=undefined;
      tick();
      if(ids.length&&!media.matches)timer=window.setInterval(tick,1000/WALK_ATLAS.fps);
    };
    schedule();
    media.addEventListener('change',schedule);
    return ()=>{
      if(timer!==undefined)window.clearInterval(timer);
      media.removeEventListener('change',schedule);
    };
  },[realtimeWalkKey]);
  // Classic mode: every officer with an accepted route walks it at once
  // (solo order, formation or whole-squad regroup). Presentation only.
  const [walks, setWalks] = useState<readonly WalkSession[]>([]);
  const [walkPoses, setWalkPoses] = useState<ReadonlyMap<string,WalkPose>>(()=>new Map());
  const poseOf=(id:string)=>realtime?undefined:walkPoses.get(id);
  // Classic mode: last lateral facing per officer, kept after arrival.
  const [classicFacing,setClassicFacing]=useState<ReadonlyMap<string,IsoSpriteSide>>(()=>new Map());
  const [fogBeforeWalk, setFogBeforeWalk] = useState<{
    explored:ReadonlySet<string>;visible:ReadonlySet<string>;
  } | null>(null);
  useEffect(()=>{if(realtime){setWalks([]);setWalkPoses(new Map());setFogBeforeWalk(null);}},[realtime]);
  useEffect(() => {
    if(!walks.length || realtime) return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      setWalkPoses(new Map());setWalks([]);return;
    }
    const paths=walks.map(walk=>walk.path.map(cell=>cell.x+':'+cell.y));
    let raf=0;
    const tick=(now:number)=>{
      const poses=new Map<string,WalkPose>();
      const finished:WalkSession[]=[];
      const sides:Array<[string,IsoSpriteSide]>=[];
      walks.forEach((walk,index)=>{
        const step=officerRouteStepAt(paths[index],now-walk.started);
        if(step.done){finished.push(walk);return;}
        const [a,b]=[step.from,step.to].map(value=>value.split(':').map(Number));
        const from=tile(a[0],a[1]),to=tile(b[0],b[1]);
        // The walk atlas faces screen-right: each tile segment decides
        // whether the officer is mirrored, so nobody walks backwards.
        const side=isoSpriteSideFromPoints({x:a[0],y:a[1]},{x:b[0],y:b[1]});
        if(side)sides.push([walk.officerId,side]);
        poses.set(walk.officerId,{officerId:walk.officerId,
          x:from.x+(to.x-from.x)*step.progress,
          y:from.y+(to.y-from.y)*step.progress,
          gridX:a[0],gridY:a[1],frame:step.frame,side});
      });
      if(sides.length)setClassicFacing(previous=>{
        let next=previous;
        for(const [id,side] of sides)if(next.get(id)!==side){
          if(next===previous)next=new Map(previous);
          (next as Map<string,IsoSpriteSide>).set(id,side);
        }
        return next;
      });
      setWalkPoses(poses);
      if(finished.length){
        // Arrivals end their own session; teammates keep walking.
        setWalks(current=>current.filter(walk=>!finished.includes(walk)));
        return;
      }
      raf=window.requestAnimationFrame(tick);
    };
    raf=window.requestAnimationFrame(tick);
    return ()=>window.cancelAnimationFrame(raf);
  },[walks]);
  const animating=!realtime&&walks.length>0&&walkPoses.size>0;
  // Rule state persists the destination immediately. During animation, do
  // not reveal the destination ahead of the actually displayed officers.
  const renderedVision = animating && fogBeforeWalk
    ? groundVisionCells(scene,units.map(unit => {
        const pose=walkPoses.get(unit.id);
        return pose ? {x:pose.gridX,y:pose.gridY} : {x:unit.gridX,y:unit.gridY};
      }))
    : fog.visible;
  // In combat the officers stand on encounter cells, not on the exploration
  // journal: sight comes from where they really are, and memory keeps every
  // cell seen since contact (replayed, so F5 keeps it too).
  const combatSightKey=combat?JSON.stringify(combat.sight):'';
  const combatFog=useMemo(()=>{
    if(!combat)return null;
    const visible=groundVisionCells(scene,[...combat.sight.now]);
    return {visible,explored:new Set([...fog.explored,
      ...groundVisionCells(scene,[...combat.sight.trail]),...visible])};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[combatSightKey,fog]);
  // Terrain seen at ANY point of the walk stays remembered (grey) for the
  // rest of it: the rule state already keeps every route step's sightline,
  // so the animation must not forget a cell the officer has walked past.
  const walkMemory=useRef<{from:unknown;cells:Set<string>}>({from:null,cells:new Set()});
  if(animating&&fogBeforeWalk){
    if(walkMemory.current.from!==fogBeforeWalk)
      walkMemory.current={from:fogBeforeWalk,cells:new Set(fogBeforeWalk.explored)};
    for(const cell of renderedVision)walkMemory.current.cells.add(cell);
  }
  const frameFog = realtime && realtimeFog ? realtimeFog : animating && fogBeforeWalk
    ? {visible:renderedVision,explored:new Set(walkMemory.current.cells)}
    : combatFog ?? fog;
  const stableExplored=useStableCellSet(frameFog.explored);
  const stableVisible=useStableCellSet(frameFog.visible);
  const displayedFog=useMemo(()=>({explored:stableExplored,visible:stableVisible}),
    [stableExplored,stableVisible]);
  // Only contacts in the squad's current line of sight are shown: the player
  // never learns a hostile position through fog.
  // Engaged contacts stay tracked for the whole encounter.
  // The science officer's scanner reads contacts through fog and walls
  // (decided 2026-12-16): shown as sensor readings, never during combat.
  const scanKey=officers.map(unit=>unit.id+':'+unit.x+':'+unit.y).join('|');
  const sensedIds=useMemo(()=>combat?new Set<string>():new Set(
    groundScannerReadings(officers,liveHostiles).map(reading=>reading.hostile)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scanKey,hostilesKey,!!combat]);
  const visibleHostiles=useMemo(()=>[...hostileAt.values()]
    .filter(hostile=>combat||displayedFog.visible.has(hostile.x+','+hostile.y)||sensedIds.has(hostile.id))
    .map(hostile=>({id:'hostile:'+hostile.id,hostile,...tile(hostile.x,hostile.y),
      sensed:!combat&&!displayedFog.visible.has(hostile.x+','+hostile.y)})),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [displayedFog.visible,hostileAt,!!combat,sensedIds]);
  // Remembered (grey) terrain shows WHAT is there, never WHO: only a contact
  // in sight (or engaged) blocks a pick, gets named or can be targeted. An
  // unseen contact's cell answers like any other floor the crew cannot reach.
  const knownHostileAt=useMemo(()=>new Map(visibleHostiles.map(item=>
    [item.hostile.x+','+item.hostile.y,item.hostile])),[visibleHostiles]);
  const blocked=useMemo(()=>new Set([...wallCells,...knownHostileAt.keys()]),[knownHostileAt]);
  // Where each contact in sight would notice the team: its 90° view cone and
  // the cells it hears. Only for contacts the player can see, and only while
  // exploring; the carried jammer and the team's posture shape it as the
  // rules do (crouched: no hearing, seen at two cells; running: heard at three).
  const watchedCells=useMemo(()=>combat?[]:visibleHostiles.map(({hostile})=>({id:hostile.id,
    cells:groundNoticeCells(mapWorld,hostile,groundCombatGear(fieldGear),stance??'walk') as {x:number;y:number}[]})),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibleHostiles,!!combat,mapWorld,fieldGear.join(),stance]);
  // A patrol in sight shows its next step: a turn, or the cell it walks to.
  const patrolHints=useMemo(()=>combat?[]:visibleHostiles.flatMap(({hostile})=>{
    const next=patrolNext.find(pose=>pose.id===hostile.id);
    return next?[{hostile,next}]:[];
  }),[visibleHostiles,!!combat,patrolNext.map(pose=>pose.id+pose.x+pose.y+pose.heading).join()]);
  const castShadows=useMemo(()=>groundCastShadows(shadowCasters,displayedFog.explored,southCutaway),
    [displayedFog.explored]);
  const [additiveRoster, setAdditiveRoster] = useState(false);
  const selectedUnit = selected.length === 1 ? units.find(unit => unit.id === selected[0]) : null;
  const leaderUnit = units.find(unit => unit.id === selected[0]);
  // Follow the leading selected officer even when a dispersed group has moved
  // away from the separate first-person campaign anchor.
  const cameraCenter = leaderUnit
    ? poseOf(leaderUnit.id) ? {x:poseOf(leaderUnit.id)!.x,y:poseOf(leaderUnit.id)!.y}
      : {x:leaderUnit.x,y:leaderUnit.y}
    : tile(position.x,position.y);
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 520px)').matches);
  const [followSquad, setFollowSquad] = useState(true);
  // Optional, camera-only inspection of a wide colony on portrait screens.
  // Portrait opens a useful already-known sector close-up; the complete
  // uncropped map stays explicitly selectable from the visible map picker.
  const [overviewSector,setOverviewSector]=useState<'all'|'west'|'center'|'east'>('all');
  // The tactical SVG must match the actual, flex-sized viewport aspect.
  // Otherwise xMidYMid letterboxes the entire scene on wide desktop displays,
  // making both the buildings and the actual officer atlases look tiny.
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({width:740,height:350});
  useEffect(() => {
    const element=viewportRef.current;
    if(!element)return;
    const update=()=>{
      const {width,height}=element.getBoundingClientRect();
      if(width<1||height<1)return;
      setViewportSize(previous=>
        Math.abs(previous.width-width)<1&&Math.abs(previous.height-height)<1
          ? previous : {width,height});
    };
    update();
    const observer=new ResizeObserver(update);
    observer.observe(element);
    return ()=>observer.disconnect();
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 520px)');
    const sync = () => setCompact(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  // Actual 18×12 canonical terrain is larger than the original 13×10
  // perimeter. Move the *camera frame*, not the ground projection / picking.
  const fullFrame=groundSurfaceFrame(scene.width,scene.height);
  const fullWidth=fullFrame.width, fullHeight=fullFrame.height;
  // Only offer a regional close-up where the squad has legitimately mapped
  // some ground. A wholly unknown sector would otherwise render as an empty
  // black viewport, misleading players into thinking the camera is broken.
  const sectorDiscovered=(lo:number,hi:number)=>
    [...displayedFog.explored].some(position=>{
      const x=Number(position.split(',')[0]);
      return Number.isFinite(x)&&x>=lo&&x<=hi;
    });
  const sectorMode=compact&&!followSquad&&overviewSector!=='all';
  const focused=compact&&followSquad;
  // Sector coordinates are *camera targets*, never newly revealed stations
  // or authored map geometry. Each uses only the existing canonical tile
  // projection and may be selected even while wholly unexplored.
  const sectorCenter=overviewSector==='west' ? tile(3,5)
    : overviewSector==='center' ? tile(8,5)
    : overviewSector==='east' ? tile(14,6) : cameraCenter;
  // Fill the *actual* map viewport, not a letterboxed preview.
  // "Mapa completo" remains an explicit, entirely un-cropped overview.
  const aspect = viewportSize.width / viewportSize.height;
  // Frame the *playable* surroundings, not almost the whole unknown board.
  // Keep the exact isometric projection/picking and separate complete overview.
  // Portrait retains enough lateral context to issue touch orders.
  // Focused portrait follow was framed at 520 world units, leaving a
  // conspicuous unoccupied band below the visible landing terrain on phones.
  // A restrained 480-unit crop makes the *real* squad and floor more legible.
  // Sector inspection retains 520; explicit full map remains un-cropped.
  // Picking continues to use the actual SVG CTM; no world/grid shifts.
  const baseCameraHeight = groundFollowCameraHeight(viewportSize.height,
    focused ? 'compact' : sectorMode ? 'sector' : 'desktop');
  // Solo and classic modes remain pixel-identical. In the opt-in continuous
  // mode, frame the real *selected* officers rather than losing followers
  // when the first selected officer walks away from the rest of the squad.
  const legacyGroupFollow=import.meta.env.DEV && typeof window!=='undefined' &&
    Boolean((window as typeof window&{__k47LegacyGroupFollow?:boolean})
      .__k47LegacyGroupFollow);
  const groupPoints=realtime&&selected.length>1
    ? units.filter(unit=>selected.includes(unit.id))
      .map(unit=>({x:unit.x,y:unit.y}))
    : [];
  const groupFrame=followSquad&&!legacyGroupFollow&&groupPoints.length>1
    ? groundRealtimeGroupFrame(groupPoints,aspect,baseCameraHeight,compact,compact?820:GROUND_FULL_SURFACE_HEIGHT)
    : null;
  const baseViewCenter=sectorMode ? sectorCenter : groupFrame?.center??cameraCenter;
  const cameraHeight=groupFrame?.height??baseCameraHeight;
  const cameraWidth = Math.round(cameraHeight * aspect);
  // An officer-centered camera leaves most of the actually known colony to
  // one side at the north/south edges, with an empty fog backdrop opposite it.
  // Follow the officer AND a small portion of the REAL, currently visible
  // traversable world. This is a bounded camera offset only: no extra cells,
  // fake discovery, changed picking or hidden mission anchors.
  const knownFloor=sceneTiles.filter(cell=>
    displayedFog.visible.has(cell.key)&&!cameraObstacles.has(cell.key));
  const knownX=knownFloor.length
    ? knownFloor.reduce((total,cell)=>total+tile(cell.x,cell.y).x,0)/knownFloor.length
    : cameraCenter.x;
  const legacyFollow=import.meta.env.DEV&&typeof window!=='undefined'&&
    Boolean((window as typeof window&{__k47LegacyFollowFraming?:boolean})
      .__k47LegacyFollowFraming);
  // The officer remains close to screen center even on 360px portrait. The
  // overview/sector inspector never inherit this follow-only displacement.
  const maxLead=Math.min(compact?28:90,cameraWidth*.13);
  const followLead=followSquad&&!groupFrame&&!legacyFollow
    ? Math.max(-maxLead,Math.min(maxLead,(knownX-cameraCenter.x)*.55))
    : 0;
  // Arrow keys pan the camera to inspect DISCOVERED ground (Away Team).
  // Camera-only: the pan is bounded to the explored tiles' projected box, so
  // it never reveals fog, and it never changes picking or any game state.
  const exploredBox=(()=>{
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const position of displayedFog.explored){
      const [x,y]=position.split(',').map(Number);
      if(!Number.isFinite(x)||!Number.isFinite(y))continue;
      const p=tile(x,y);
      left=Math.min(left,p.x);right=Math.max(right,p.x);
      top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
    }
    return Number.isFinite(left)?{left,right,top,bottom}:null;
  })();
  const panEnabled=followSquad||sectorMode;
  const viewCenter=baseViewCenter;
  const cameraX0 = cameraWidth >= fullWidth
    ? fullFrame.left+Math.round((fullWidth-cameraWidth)/2)
    : Math.max(fullFrame.left, Math.min(fullFrame.left+fullWidth-cameraWidth,
        Math.round(viewCenter.x-cameraWidth/2+followLead)));
  // Portrait HUD (view bar, radio) overlays the top of the board. With the
  // distant camera the northern rows would sit underneath it and could not be
  // tapped, so compact framing may rise above the map edge: the HUD then
  // covers backdrop, not playable cells. Camera-only; picking is unchanged.
  const hudInset = compact ? GROUND_COMPACT_HUD_INSET : 0;
  const cameraY0 = Math.max(fullFrame.top-hudInset, Math.min(fullFrame.top+fullHeight-cameraHeight,
    Math.round(viewCenter.y-cameraHeight*.56)));
  // The pan offsets the already-clamped camera box, then is clamped again:
  // to the frame (no empty margins) and so the view centre stays over
  // explored ground (or where it already was). Pan 0 is exactly the
  // unpanned camera; a pan the frame cannot honour is never stored.
  const clampPan=(pan:Point):Point=>{
    if(!exploredBox)return {x:0,y:0};
    const axis=(start:number,offset:number,size:number,frameLow:number,frameHigh:number,
      knownLow:number,knownHigh:number)=>{
      const centre=start+size/2;
      const low=Math.max(frameLow,Math.min(centre,knownLow)-size/2);
      const high=Math.min(frameHigh-size,Math.max(centre,knownHigh)-size/2);
      if(low>high)return 0;
      return Math.max(Math.min(low,start),Math.min(Math.max(high,start),start+offset))-start;
    };
    return {
      x:axis(cameraX0,pan.x,cameraWidth,fullFrame.left,fullFrame.left+fullWidth,
        exploredBox.left,exploredBox.right),
      y:axis(cameraY0,pan.y,cameraHeight,fullFrame.top-hudInset,fullFrame.top+fullHeight,
        exploredBox.top,exploredBox.bottom),
    };
  };
  const [cameraPan,setCameraPan]=useState<Point>({x:0,y:0});
  const appliedPan=panEnabled?clampPan(cameraPan):{x:0,y:0};
  const panRef=useRef({clampPan,panEnabled});panRef.current={clampPan,panEnabled};
  const cameraX=Math.round(cameraX0+appliedPan.x), cameraY=Math.round(cameraY0+appliedPan.y);
  const cameraView = !followSquad&&!sectorMode
    ? fullFrame.left+' '+fullFrame.top+' '+fullWidth+' '+fullHeight
    : cameraX+' '+cameraY+' '+cameraWidth+' '+cameraHeight;
  const knownObjective=scene.objects.find(object=>object.id===missionTargetId&&
    displayedFog.explored.has(object.x+','+object.y));
  const edgeFrame=!followSquad&&!sectorMode
    ?fullFrame:{left:cameraX,top:cameraY,width:cameraWidth,height:cameraHeight};
  const objectiveEdge=knownObjective?groundObjectiveEdge(tile(knownObjective.x,knownObjective.y),edgeFrame,viewportSize):null;
  const [moveMode, setMoveMode] = useState(false);
  const panKeysRef=useRef({disabled,moveMode});panKeysRef.current={disabled,moveMode};
  useEffect(()=>{
    const PAN:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const onKey=(event:globalThis.KeyboardEvent)=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
      const {disabled:off,moveMode:armed}=panKeysRef.current;
      // An armed «Mover» keeps arrows for its keyboard destination cursor.
      if(off||armed||!panRef.current.panEnabled)return;
      const target=event.target as HTMLElement|null;
      if(target&&(target.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)))return;
      if(event.key==='Home'||event.key==='c'||event.key==='C'){
        event.preventDefault();setCameraPan({x:0,y:0});return;
      }
      const step=PAN[event.key];
      if(!step)return;
      event.preventDefault();
      setCameraPan(pan=>panRef.current.clampPan({x:pan.x+step[0]*60,y:pan.y+step[1]*30}));
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
  // Away Team-style hotkeys: 1..N select that officer alone, Shift+N adds
  // or removes them from the selection, A selects the whole team (same
  // rules as the crew rail and «Todos»).
  const hotkeyRef=useRef({disabled,squad});hotkeyRef.current={disabled,squad};
  useEffect(()=>{
    const onKey=(event:globalThis.KeyboardEvent)=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
      const target=event.target as HTMLElement|null;
      if(target&&(target.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)))return;
      const {disabled:off,squad:crew}=hotkeyRef.current;
      if(event.code==='KeyA'&&!event.shiftKey){
        if(off||!crew.length)return;
        event.preventDefault();
        setSelected(crew.map(officer=>officer.id));
        return;
      }
      const digit=/^Digit([1-9])$/.exec(event.code)?.[1];
      if(!digit)return;
      const officer=crew[Number(digit)-1];
      if(off||!officer)return;
      event.preventDefault();
      setSelected(previous=>selectOfficer(
        crew.map(item=>({id:item.id,x:0,y:0,visible:true})),
        previous,officer.id,event.shiftKey));
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
  const [queueFor,setQueueFor]=useState<string[]|null>(null);
  // A contextual body target is transient intent, not another inventory.
  const [lootTarget,setLootTarget]=useState<string|null>(null);
  const [cacheTarget,setCacheTarget]=useState<string|null>(null);
  const [confirmEvac,setConfirmEvac]=useState(false);
  const targetedCache=!combat?caches.find(cache=>cache.id===cacheTarget):undefined;
  useEffect(()=>{
    if(cacheTarget&&(!targetedCache||disabled))setCacheTarget(null);
  },[cacheTarget,targetedCache?.id,disabled]);
  // Announce a new detection once; a restored journal (F5) is not news.
  const announcedCaches=useRef(caches.length);
  useEffect(()=>{
    if(caches.length>announcedCaches.current){
      const found=caches[caches.length-1];
      setLastNotice('move');
      setMoveNotice(officerName(found.detectedBy)+' detecta un alijo oculto: '+found.label+'.');
    }
    announcedCaches.current=caches.length;
  },[caches.length]);
  const [moveNotice, setMoveNotice] = useState('Selecciona un oficial o todo el equipo para dar una orden.');
  const [orderedIds,setOrderedIds]=useState<string[]>([]);
  const [scienceNotice, setScienceNotice] = useState('Acerca un oficial a la sonda científica para investigarla.');
  const [medicalNotice, setMedicalNotice] = useState('Acerca un oficial al puesto de socorro para atender a los civiles.');
  const [perimeterNotice, setPerimeterNotice] = useState('Acerca un oficial a la baliza para establecer contacto.');
  const [lastNotice, setLastNotice] = useState<'move' | 'science' | 'medical' | 'perimeter'>('move');
  // An accepted realtime order describes live movement, not a permanent
  // status. Once all requested routes complete, say so rather than showing
  // "en marcha" indefinitely next to stationary officers.
  // Reserve the full callsign envelope even for compact initials, so hover
  // cannot reveal a label over another officer. Never move the actual actor.
  const plateLayout=realtime?visibleGroundNameplates(units.map(unit=>{
    const hasArt=readyArt.has(unit.id)||(realtimeMovingIds.includes(unit.id)&&readyWalk.has(unit.id));
    return {id:unit.id,x:unit.x,y:unit.y,bodyTop:GROUND_OFFICER_PLATES[hasArt?'art':'proxy'].bodyTop,
      plateY:GROUND_OFFICER_PLATES[hasArt?'art':'proxy'].plateY,plateWidth:Math.max(31,unit.name.split(' ')[0].length*6.4+12),
      selected:selected.includes(unit.id)};
  })):null;
  const visibleMoveNotice=realtime
    ? groundRealtimeMoveNotice(moveNotice,orderedIds,realtimeMovingIds)
    : moveNotice;
  // On an actual touch phone, beta floor taps already issue a command.
  // Explain the one-tap affordance in the existing status strip, without a
  // new overlay over officers, objectives or the canonical picking plane.
  const touchMoveNotice=realtime&&queueFor!==null
    ? 'Añadir destino: toca el terreno para prolongar '+(queueFor.length===1?'la ruta del oficial.':'las rutas de la formación.')
    : realtime&&compact&&
    moveNotice==='Selecciona un oficial o todo el equipo para dar una orden.'
    ? 'Toca el terreno para ordenar al oficial o equipo seleccionado.'
    : visibleMoveNotice;
  const stationAtHand=(station:Point|undefined)=>{
    if(!station||!selectedUnit)return false;
    const current={x:selectedUnit.gridX,y:selectedUnit.gridY};
    return realtime
      ? groundRealtimeStationApproach(current,station,realtimeMovingIds.includes(selectedUnit.id)).reason===null
      : Math.abs(current.x-station.x)+Math.abs(current.y-station.y)===1;
  };
  const probeAtHand=stationAtHand(scene.objects.find(object=>object.id==='probe'&&object.type==='station'));
  const reliefAtHand=stationAtHand(scene.objects.find(object=>object.id==='relief-point'&&object.type==='station'));
  const perimeterAtHand=stationAtHand(scene.objects.find(object=>object.id==='perimeter-uplink'&&object.type==='station'));
  const archiveAtHand=stationAtHand(scene.objects.find(object=>object.id==='sensor-vault'&&object.type==='station'));
  const transportAtHand=stationAtHand(scene.objects.find(object=>object.id==='beam-out'&&object.type==='transition'));
  type StationOrder='inspect-probe'|'assist-civilians'|'perimeter-contact'|'recover-archive'|'return-transport';
  const orderAtHand=(order:StationOrder)=>order==='inspect-probe'?probeAtHand
    :order==='assist-civilians'?reliefAtHand:order==='recover-archive'?archiveAtHand:order==='return-transport'?transportAtHand:perimeterAtHand;
  // The single canonical path for station orders: the toolbar buttons and
  // the contextual click both call it, so mission effects never diverge.
  const runStationOrder=(order:StationOrder)=>{
    if(combat)return false;
    if(disabled||!selectedUnit||!orderAtHand(order))return false;
    if(order==='inspect-probe'){setLastNotice('science');setScienceNotice(onInspectProbe(selectedUnit.id));}
    else if(order==='assist-civilians'){setLastNotice('medical');setMedicalNotice(onAssistCivilians(selectedUnit.id));}
    else if(order==='return-transport'){
      setLastNotice('move');setMoveNotice(onReturnTransport?.(selectedUnit.id)??'Transporte no disponible.');
    }else if(order==='recover-archive'){
      setLastNotice('move');setMoveNotice(onRecoverArchive?.(selectedUnit.id)??'Archivo no disponible.');
    }else{setLastNotice('perimeter');setPerimeterNotice(onPerimeterContact(selectedUnit.id));}
    return true;
  };
  // Clicking a distant station walks the officer to its nearest free side
  // and performs the order on arrival (after the walk animation settles).
  const [pendingOrder,setPendingOrder]=useState<{officerId:string;order:StationOrder}|null>(null);
  useEffect(()=>{
    if(!pendingOrder)return;
    if(!selectedUnit||selectedUnit.id!==pendingOrder.officerId){setPendingOrder(null);return;}
    if(walks.length||!orderAtHand(pendingOrder.order))return;
    setPendingOrder(null);
    runStationOrder(pendingOrder.order);
  });
  const [keyboardCell, setKeyboardCell] = useState<Point>(() => ({x:position.x,y:position.y}));
  const [marquee, setMarquee] = useState<{ start: Point; end: Point } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const screenRoster = () => {
    const root = svg.current;
    const matrix = root?.getScreenCTM();
    if (!root || !matrix) return null;
    return units.map(unit => {
      const point = root.createSVGPoint();
      const pose = walkPoses.get(unit.id);
      point.x = pose ? pose.x : unit.x;
      point.y = pose ? pose.y : unit.y;
      const center = point.matrixTransform(matrix);
      return { id: unit.id, x: center.x, y: center.y, visible: true };
    });
  };

  // Pick the canonical ground grid through overlapping officer art, not from
  // the clicked decorative SVG element's identity.
  const pickGroundCell = (clientX: number, clientY: number): string | null => {
    const root = svg.current;
    const matrix = root?.getScreenCTM();
    if (!root || !matrix) return null;
    const pointer = root.createSVGPoint();
    pointer.x = clientX;
    pointer.y = clientY;
    const local = pointer.matrixTransform(matrix.inverse());
    const u = (local.x - 440) / 40;
    const v = (local.y - 52) / 20;
    const x = Math.round((u + v) / 2);
    const y = Math.round((v - u) / 2);
    if (x < 0 || y < 0 || x >= scene.width || y >= scene.height) return null;
    const center = tile(x, y);
    if (Math.abs(local.x - center.x) / 40 + Math.abs(local.y - center.y) / 20 > 1) return null;
    return x + ',' + y;
  };
  const pickFreePoint=(clientX:number,clientY:number):Point|null=>{
    const root=svg.current,matrix=root?.getScreenCTM();
    if(!root||!matrix)return null;
    const p=root.createSVGPoint();p.x=clientX;p.y=clientY;
    const local=p.matrixTransform(matrix.inverse());
    const u=(local.x-440)/40,v=(local.y-52)/20;
    const x=(u+v)/2,y=(v-u)/2;
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||
      x>scene.width-1||y>scene.height-1)return null;
    // At 390px, a full 18x12 overview grants only ~24 CSS px per tile.
    // A pointer aimed at its center may land 0.03-0.06 tiles off-center.
    // Quantize only near BOTH center axes; deliberate sub-cell clicks remain
    // fractional, and every destination still passes canonical pathfinding.
    const nearX=Math.round(x),nearY=Math.round(y);
    return Math.abs(x-nearX)<.09&&Math.abs(y-nearY)<.09
      ? {x:nearX,y:nearY} : {x,y};
  };
  const requestMove = (tileId: string | null, exact?:Point|null, queue=false): boolean => {
    if (!tileId || disabled) return false;
    setLootTarget(null);
    setLastNotice('move');
    setPendingOrder(null);
    setMoveMode(false);
    setQueueFor(null);
    const append=realtime&&(queue||queueFor!==null);
    if(append&&queueFor!==null&&
       (selected.length!==queueFor.length||selected.some((id,i)=>id!==queueFor[i]))){
      setOrderedIds([]);
      setMoveNotice('La selección ha cambiado. Las rutas actuales se conservan.');
      return false;
    }
    setOrderedIds([]);
    if (!selected.length) {
      setMoveNotice('Selecciona uno o varios oficiales antes de marchar.');
      return false;
    }
    const [x,y] = tileId.split(',').map(Number);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || blocked.has(tileId) ||
        scene.objects.some(object => object.x === x && object.y === y)) {
      setMoveNotice('Casilla bloqueada u ocupada; el equipo no se mueve.');
      return false;
    }
    const destination=realtime&&exact?exact:{x,y};
    if((!realtime && selected.length===squad.length && allowWholeMove &&
        x===position.x && y===position.y) ||
        (!append&&selected.length===1&&selectedUnit&&
         Math.hypot(selectedUnit.gridX-destination.x,selectedUnit.gridY-destination.y)<.025)){
      setMoveNotice('La selección ya está en ese punto.');return false;
    }
    const outcome=onMove(destination,[...selected],append);
    const success = typeof outcome==='boolean' ? outcome : outcome.moved;
    const accepted=!realtime&&success&&typeof outcome!=='boolean'
      ? outcome.walks.filter(walk=>walk.path.length>1) : [];
    if(accepted.length){
      setFogBeforeWalk(displayedFog);
      const started=performance.now();
      const next=[...walks];
      const poses=new Map(walkPoses);
      for(const {officerId,path} of accepted){
        const index=next.findIndex(walk=>walk.officerId===officerId);
        const first=path[0], last=index>=0?next[index].path.at(-1):undefined;
        // Consecutive accepted commands for one officer append to the same
        // animation timeline. Never jump through a wall to the next command.
        if(last&&last.x===first.x&&last.y===first.y){
          next[index]={...next[index],path:[...next[index].path,...path.slice(1)]};
          continue;
        }
        // Face the first step immediately, before the first animation frame.
        const side=path[1]?isoSpriteSideFromPoints(first,path[1]):null;
        poses.set(officerId,{officerId,...tile(first.x,first.y),
          gridX:first.x,gridY:first.y,frame:0,side});
        const session={officerId,path,started};
        if(index>=0)next[index]=session;else next.push(session);
      }
      setWalks(next);setWalkPoses(poses);
    }else if(success && !realtime){
      setWalks([]);setWalkPoses(new Map());
    }
    const name = selected.length === 1 ? squad.find(officer => officer.id === selected[0])?.name :
      'Formación de ' + selected.length + ' oficiales';
    if(success&&realtime)setOrderedIds([...selected]);
    // Noticed on the way: say where the walk really ended, not the order.
    const halted=success&&typeof outcome!=='boolean'&&outcome.halted;
    const stop=halted&&selected.length===1?outcome.walks.find(walk=>walk.officerId===selected[0])?.path.at(-1):null;
    // Only heard: the contact comes to look where the noise was; no fight yet.
    const heard=success&&typeof outcome!=='boolean'&&outcome.heard?.length?outcome.heard:null;
    const watching=heard?(heard.join(' y ')+(heard.length>1?' han':' ha')+' oído algo y va'+
      (heard.length>1?'n':'')+' a investigar.'):'';
    setMoveNotice(heard ? (halted ? name+' se detiene'+(stop?' en '+stop.x+':'+stop.y:'')+': '+watching
      : name+' en torno a '+x+':'+y+'. '+watching) :
      halted ? (stop ? name+' se detiene en '+stop.x+':'+stop.y+': un contacto la ha detectado.'
      : name+' se detiene: un contacto ha detectado al equipo.') :
      success ? name + (realtime?' en marcha hacia ':' en torno a ') +
      (realtime?groundMoveTargetLabel(destination,selected.length):x+':'+y) :
      append?'No se pudo añadir el destino; se conserva la ruta anterior.':
      'No existe una formación segura: casilla ocupada o destino bloqueado.');
    // A confirmed order recentres the camera on the crew that now walks.
    if(success){setCameraPan({x:0,y:0});playGameCue('order');}
    return success;
  };
  const onBoardKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (disabled || !moveMode || event.altKey || event.ctrlKey || event.metaKey) return;
    const offsets: Record<string, [number,number]> = {
      ArrowUp:[0,-1], ArrowRight:[1,0], ArrowDown:[0,1], ArrowLeft:[-1,0],
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      requestMove(keyboardCell.x + ',' + keyboardCell.y,null,event.shiftKey);
    } else if (offsets[event.key]) {
      event.preventDefault();
      setKeyboardCell(cell => ({
        x: Math.max(0,Math.min(scene.width-1,cell.x+offsets[event.key][0])),
        y: Math.max(0,Math.min(scene.height-1,cell.y+offsets[event.key][1])),
      }));
    }
  };
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if(disabled||!event.isPrimary)return;
    // Firefox can bypass contextmenu for Shift+right click. Dispatch the
    // explicit queue command on pointerdown; never dispatch it twice.
    if(realtime&&event.button===2&&event.shiftKey){
      event.preventDefault();
      requestMove(pickGroundCell(event.clientX,event.clientY),pickFreePoint(event.clientX,event.clientY),true);
      return;
    }
    if(event.button!==0)return;
    const target = (event.target as Element).closest('[data-officer-id]')?.getAttribute('data-officer-id') ?? null;
    const tileTarget = pickGroundCell(event.clientX, event.clientY);
    gesture.current = {
      startedAt:performance.now(),
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      target,
      tile: tileTarget,
      additive: event.shiftKey,
      dragged: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  // One rule for click AND hover, so the preview always matches the order.
  // Station art is tall, so its own base cell is often hidden behind it:
  // its wayfinding plaque is the natural target for that station. Only
  // discovered stations count; unknown cells disclose nothing.
  const knownStationAt=(tileId:string|null,point:Point,onOfficer:boolean)=>{
    if(onOfficer)return null;
    const knownObjects=scene.objects.filter(object=>
      displayedFog.explored.has(object.x+','+object.y));
    const plaqueHit=knownObjects.find(object=>{
      const face=svg.current?.querySelector('[data-testid="ground-waypoint-metal-face-'+object.id+'"]');
      if(!face)return false;
      const r=face.getBoundingClientRect();
      return r.width>0&&point.x>=r.left&&point.x<=r.right&&point.y>=r.top&&point.y<=r.bottom;
    });
    return plaqueHit??knownObjects.find(object=>object.x+','+object.y===tileId)??null;
  };
  // The side of a station the selected officer would really walk to: the
  // shortest accepted dry run over known free cells. The nearest side as the
  // crow flies may be taken by a teammate or lie behind a long detour. Map
  // preview, map order and panel order share it, so the drawn route is the
  // one that gets walked.
  const stationApproach=(station:Point):Point|null=>{
    if(!selectedUnit||!previewMove||disabled)return null;
    const choices=[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>({x:station.x+dx,y:station.y+dy}))
      .filter(p=>displayedFog.explored.has(p.x+','+p.y)&&!blocked.has(p.x+','+p.y)&&
        !scene.objects.some(o=>o.x===p.x&&o.y===p.y))
      .map(p=>({p,preview:previewMove(p,[selectedUnit.id])})).filter(c=>c.preview.ok)
      .sort((a,b)=>a.preview.paths.flat().length-b.preview.paths.flat().length);
    return choices[0]?.p??null;
  };
  const contextActionAt=(tileId:string|null,point:Point,onOfficer:boolean)=>{
    const knownObjects=scene.objects.filter(object=>displayedFog.explored.has(object.x+','+object.y));
    const object=knownStationAt(tileId,point,onOfficer);
    const action=groundContextAction({
      cell:object?object.x+','+object.y:tileId,onOfficer,
      selectedCount:selected.length,
      officer:selectedUnit?{x:selectedUnit.gridX,y:selectedUnit.gridY}:null,
      objects:knownObjects,blocked,width:scene.width,height:scene.height});
    if(combat||action.kind!=='approach'||!object)return action;
    const side=stationApproach(object);
    return side?{...action,cell:side.x+','+side.y}:action;
  };
  const [hover,setHover]=useState<{kind:string;cell:string|null;station:string|null}|null>(null);
  const [planned,setPlanned]=useState<{key:string;kind:string;cell:string|null;station:string|null;
    order:string|null;exact:Point|null}|null>(null);
  // Context disclosure is UI-only; the existing station order still owns
  // proximity, the actual officer, skill checks and the mission journal.
  const [contextStationId,setContextStationId]=useState<string|null>(null);
  const visibleBodies=fallenContacts.filter(contact=>
    displayedFog.visible.has(contact.x+','+contact.y)&&
    !shotPlayback.some(shot=>shot.lethal&&!shot.enemy&&shot.target===contact.id));
  const targetedBody=!combat&&salvage?visibleBodies.find(contact=>contact.id===lootTarget):undefined;
  useEffect(()=>{
    if(lootTarget&&(!targetedBody||disabled))setLootTarget(null);
  },[lootTarget,targetedBody?.id,disabled]);
  useEffect(()=>{
    if(!lootTarget)return;
    return pushEscapeLayer(()=>{setLootTarget(null);setPlanned(null);setHover(null);return true;});
  },[lootTarget]);
  // Closing the terms only hides them for this visit; F5 offers them again.
  const [termsClosed,setTermsClosed]=useState(false);
  const stationActions={
    probe:{order:'inspect-probe',action:'Investigar sonda',discipline:'science',label:'Ciencia'},
    'relief-point':{order:'assist-civilians',action:'Atender civiles',discipline:'medicine',label:'Medicina'},
    'perimeter-uplink':{order:'perimeter-contact',action:'Establecer contacto',discipline:'diplomacy',label:'Diplomacia'},
    'sensor-vault':{order:'recover-archive',action:'Procesar archivo',discipline:'technical',label:'Ciencia / Ingeniería'},
    'beam-out':{order:'return-transport',action:'Solicitar transporte',discipline:null,label:'Regreso de todo el equipo'},
  } as const;
  const stationAction=(id:string|null)=>id&&Object.hasOwn(stationActions,id)
    ?stationActions[id as keyof typeof stationActions]:null;
  const contextStation=scene.objects.find(o=>o.id===contextStationId&&displayedFog.explored.has(o.x+','+o.y));
  const stationDetails=stationAction(contextStationId);
  const contextSkill=(id:string)=>{
    const skills=OFFICERS.find(o=>o.id===id)?.skills;
    if(!skills||!stationDetails||!stationDetails.discipline)return 0;
    return stationDetails.discipline==='technical'?Math.max(skills.science,skills.engineering):skills[stationDetails.discipline];
  };
  const transportContext=stationDetails?.order==='return-transport';
  const recommended=stationDetails&&!transportContext?[...squad].sort((a,b)=>contextSkill(b.id)-contextSkill(a.id))[0]:null;
  const contextAtHand=!!contextStation&&stationAtHand(contextStation);
  const contextApproach=contextStation&&stationDetails&&!contextAtHand&&!animating&&!combat
    ?stationApproach(contextStation):null;
  const closeStationContext=()=>{setContextStationId(null);setPlanned(null);setHover(null);};
  useEffect(()=>{
    if(disabled||combat||animating)setContextStationId(null);
  },[disabled,combat,animating]);
  useEffect(()=>{
    if(!contextStationId)return;
    return pushEscapeLayer(()=>{closeStationContext();return true;});
  },[contextStationId]);
  // Leaving the encounter must discard the previous tactical UI intent.
  // In particular a hover from the last shot is not a new movement order.
  const outcomeRef=useRef('');
  const phase=combat?.phase;
  useLayoutEffect(()=>{
    if(phase==='victory'||phase==='truce'){
      outcomeRef.current=phase==='victory'?'Contactos neutralizados.':'Alto el fuego.';
      setPlanned(null);setHover(null);setMoveMode(false);setQueueFor(null);
      setOrderedIds([]);setLastNotice('move');setMoveNotice(outcomeRef.current);
    }else if(phase){
      outcomeRef.current='';
    }
  },[phase]);
  useEffect(()=>{
    if(phase||!outcomeRef.current)return;
    const message=outcomeRef.current;
    outcomeRef.current='';
    setLastNotice('move');setMoveNotice(message);
    const timer=window.setTimeout(()=>setMoveNotice(previous=>previous===message?'':previous),2600);
    return ()=>window.clearTimeout(timer);
  },[phase]);
  // A changed selection or a disabled board drops any planned order.
  const selectionKey=selected.join(',');
  useEffect(()=>{setPlanned(null);},[selectionKey,disabled]);
  // Esc cancels a planned order (or an armed «Mover») before pausing.
  const plannedRef=useRef(planned);plannedRef.current=planned;
  const moveModeRef=useRef(moveMode);moveModeRef.current=moveMode;
  useEffect(()=>pushEscapeLayer(()=>{
    if(!plannedRef.current&&!moveModeRef.current)return false;
    setPlanned(null);setMoveMode(false);
    setLastNotice('move');setMoveNotice('Orden cancelada.');
    return true;
  }),[]);
  // Hover feedback for the selected crew: the planned route and target in
  // green when the order is possible, the target in red when it is not.
  // Computed by the SAME dry-run rules as the click; never commits.
  const unitsKey=units.map(unit=>unit.id+':'+unit.gridX.toFixed(2)+':'+unit.gridY.toFixed(2)).join('|');
  // Where the current selection can go, shown only while it stands still
  // (planning time) so walking never pays for 100+ dry-run orders per step.
  // Cost guard: realtime and single-officer dry runs are ~1 ms per cell and
  // the classic whole squad uses one shared search (reachableMove). The
  // classic multi-officer formation dry run (~6-230 ms per cell) is skipped;
  // its hover preview still answers per cell.
  // Classic orders commit final cells at once, so the grid stays truthful
  // for a selection whose officers stand still while teammates walk.
  const squadMoving=realtime?realtimeMovingIds.length>0
    :walks.some(walk=>selected.includes(walk.officerId));
  // null = this selection needs the sliced (multi-ms per cell) evaluation.
  const walkableNow=useMemo(()=>{
    if(disabled||!previewMove||!selected.length||squadMoving)return [] as string[];
    const bulk=realtime?null:reachableMove?.([...selected])??null;
    if(bulk)return walkableCells(sceneTiles,displayedFog.explored,cameraObstacles,
      target=>bulk.has(target.x+','+target.y));
    if(!realtime&&selected.length>1)return null;
    return walkableCells(sceneTiles,displayedFog.explored,cameraObstacles,
      target=>previewMove(target,[...selected]).ok);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[realtime,selectionKey,unitsKey,displayedFog.explored,squadMoving,disabled,previewMove,reachableMove]);
  const walkableKey=selectionKey+'|'+unitsKey+'|'+displayedFog.explored.size;
  const [slicedWalkable,setSlicedWalkable]=useState<{key:string;cells:string[]}|null>(null);
  useEffect(()=>{
    if(walkableNow!==null||!previewMove)return;
    const key=walkableKey,ids=[...selected];
    return walkableCellsSliced(sceneTiles,displayedFog.explored,cameraObstacles,
      target=>previewMove(target,ids).ok,cells=>setSlicedWalkable({key,cells}));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[walkableNow,walkableKey,previewMove]);
  const walkable=walkableNow??(slicedWalkable?.key===walkableKey?slicedWalkable.cells:[]);
  const shown=planned??hover;
  const ORDER_LABELS:Record<string,string>={'inspect-probe':'Investigar',
    'assist-civilians':'Atender civiles','perimeter-contact':'Establecer contacto','recover-archive':'Procesar archivo','return-transport':'Regresar'};
  const hoverPreview=useMemo(()=>{
    if(!shown||disabled||!selected.length)return null;
    const mode=planned?'planned':'hover';
    const order=planned?.order??stationAction(shown.station)?.order??null;
    const station=shown.station?scene.objects.find(object=>object.id===shown.station)??null:null;
    const stationCell=station?station.x+','+station.y:null;
    const hostileHere=shown.cell?knownHostileAt.get(shown.cell):undefined;
    if(combat&&hostileHere&&shown.cell){
      const shot=selected.length===1?combat.shot(selected[0],hostileHere.id):{ok:false,reason:'select-one'};
      return {mode,ok:shot.ok,target:shown.cell,stationCell:null,paths:[] as Point[][],
        label:shot.ok?'Disparar · −'+shot.damage:hostileHere.label+' · '+(SHOT_REASONS[shot.reason??'']??'Elige un oficial'),
        anchor:shown.cell};
    }
    const labelFor=(ok:boolean)=>!ok?(hostileHere?'Hostil · '+hostileHere.label
      :shown.kind==='blocked'?'Bloqueado':'Sin ruta')
      :shown.kind==='move'?'Mover':order?ORDER_LABELS[order]??'Usar'
      :shown.kind==='use'?'Usar':'Acercarse';
    if(shown.kind==='blocked')return {mode,ok:false,target:shown.cell,stationCell:null,
      paths:[] as Point[][],label:labelFor(false),anchor:shown.cell};
    if(shown.kind==='use')return {mode,ok:true,target:null,stationCell,paths:[] as Point[][],
      label:labelFor(true),anchor:stationCell};
    if((shown.kind==='move'||shown.kind==='approach')&&shown.cell&&previewMove){
      const [x,y]=shown.cell.split(',').map(Number);
      const result=previewMove({x,y},[...selected]);
      // While patrols walk the map the verdict says how long the order takes
      // in the team's posture: one beat for every N cells of the longest walk.
      let beats='';
      if(result.ok&&stance&&!combat){
        try{
          const n=groundStanceBeats(Math.max(0,...result.paths.map(path=>path.length-1)),stance);
          beats=' · '+n+(n===1?' turno':' turnos');
        }catch{/* unknown posture: no estimate */}
      }
      return {mode,ok:result.ok,target:shown.cell,stationCell,paths:result.ok?result.paths:[],
        label:labelFor(result.ok)+beats,anchor:stationCell??shown.cell,
        beats:beats?Number(beats.replace(/\D/g,'')):undefined};
    }
    return null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[shown,planned,disabled,selectionKey,unitsKey,previewMove,combat,knownHostileAt,stance]);
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (!gesture.current && event.pointerType==='mouse' && !disabled) {
      const onOfficer=!!(event.target as Element).closest('[data-officer-id]');
      const action=contextActionAt(pickGroundCell(event.clientX,event.clientY),
        {x:event.clientX,y:event.clientY},onOfficer);
      const next=action.kind==='select'?null:{kind:action.kind,
        cell:'cell' in action?action.cell as string:null,
        station:'station' in action?action.station as string:null};
      setHover(prev=>prev?.kind===next?.kind&&prev?.cell===next?.cell&&prev?.station===next?.station?prev:next);
    }
    if (!gesture.current || gesture.current.pointerId !== event.pointerId) return;
    const end = { x: event.clientX, y: event.clientY };
    gesture.current.dragged ||= isSelectionDrag(gesture.current.start, end);
    setMarquee(gesture.current.dragged
      ? { start: gesture.current.start, end } : null);
  };
  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    gesture.current = null;
    setMarquee(null);
    const roster = screenRoster();
    if (!roster || disabled) return;
    const end = { x: event.clientX, y: event.clientY };
    // One genuine touch on empty terrain issues the real continuous order,
    // without the extra Mover tap. Officer taps still select, marquee drags
    // still select, and desktop mouse/classic movement remain unchanged.
    // An armed «Mover» (keyboard/assistive path, queue) still orders at once.
    if (!start.dragged && !isSelectionDrag(start.start, end) &&
        moveMode && start.tile) {
      requestMove(start.tile,realtime?pickFreePoint(event.clientX,event.clientY):null);
      return;
    }
    // Away Team default order: with crew selected, the clicked cell decides.
    // Free floor moves, a station is used (or approached, then used), a wall
    // is refused without dropping the selection. Officers still select, a
    // marquee still selects, Shift still edits the selection.
    if (!start.dragged && !isSelectionDrag(start.start, end) && !start.additive) {
      // Corpses remain passive SVG art and traversable terrain. Only the
      // exploration primary interaction targets a body; explicit move
      // mode, right click, officer selection and combat retain their rules.
      // A detected cache opens its own panel, like a body, never a move.
      const cacheHere=!combat&&!animating&&!start.target?
        caches.find(cache=>cache.x+','+cache.y===start.tile):undefined;
      if(cacheHere){
        setContextStationId(null);setPlanned(null);setHover(null);setLootTarget(null);setCacheTarget(cacheHere.id);
        setLastNotice('move');setMoveNotice('Abrir '+cacheHere.label+' · elige un oficial y la acción disponible.');
        return;
      }
      setCacheTarget(null);
      const body=!combat&&salvage&&!animating&&!start.target?
        visibleBodies.find(contact=>contact.x+','+contact.y===start.tile):undefined;
      if(body){
        setContextStationId(null);setPlanned(null);setHover(null);setLootTarget(body.id);
        setLastNotice('move');setMoveNotice('Registrar '+body.label+' · elige un oficial y la acción disponible.');
        return;
      }
      setLootTarget(null);
      const station=knownStationAt(start.tile,end,!!start.target);
      const details=stationAction(station?.id??null);
      if(!combat&&station&&details){
        // First tap reveals explicit actions, a held touch reveals the same
        // disclosure without committing a movement or interaction.
        setContextStationId(station.id);
        // Transport always requires the explicit panel action, then the
        // existing whole-team confirmation. No accidental double-tap exit.
        if(details.order==='return-transport'||!selected.length||event.pointerType==='touch'&&performance.now()-start.startedAt>=450){
          setPlanned(null);return;
        }
      }else setContextStationId(null);
      const action=contextActionAt(start.tile,end,!!start.target);
      // Plan first, confirm second (Away Team): the first click/tap shows
      // the route and what will happen there; another click/tap on the same
      // shown target executes it; a different target re-plans; Esc cancels.
      const contactHere=combat&&action.kind==='blocked'?knownHostileAt.get(action.cell as string):undefined;
      if(combat&&contactHere){
        setLastNotice('move');
        const shooter=selected.length===1?selected[0]:null;
        if(!shooter){setMoveNotice('Selecciona un solo oficial para disparar.');return;}
        const shot=combat.shot(shooter,contactHere.id);
        const key='fire|'+action.cell+'|'+shooter;
        if(planned?.key!==key){
          setPlanned({key,kind:'blocked',cell:action.cell as string,station:null,order:null,exact:null});
          setMoveNotice(shot.ok
            ? 'Disparo de '+officerName(shooter)+' a '+contactHere.label+': −'+shot.damage+
              ' (PV '+shot.remainingHp+')'+(shot.carbine?' · carabina de pulsos':'')+'. Toca otra vez para disparar.'
            : officerName(shooter)+' no puede disparar: '+(SHOT_REASONS[shot.reason??'']??shot.reason)+'.');
          return;
        }
        setPlanned(null);setHover(null);
        if(shot.ok&&combat.command({type:'fire',officer:shooter,hostile:contactHere.id}))
          playAcceptedTacticalShot();
        setMoveNotice('');
        return;
      }
      if(combat&&(action.kind==='use'||action.kind==='approach')){
        setLastNotice('move');
        setMoveNotice('En combate: resuelve el contacto antes de usar estaciones.');
        return;
      }
      if(action.kind!=='select'){
        const cell='cell' in action?action.cell as string:null;
        const station='station' in action?action.station as string:null;
        const key=action.kind+'|'+cell+'|'+station;
        if(planned?.key!==key){
          setPlanned({key,kind:action.kind,cell,station,
            order:'order' in action?action.order as string|null:null,
            exact:realtime?pickFreePoint(event.clientX,event.clientY):null});
          setLastNotice('move');
          setMoveNotice(action.kind==='blocked'
            ? (knownHostileAt.has(cell??'') ? 'Contacto hostil: '+knownHostileAt.get(cell??'')!.label+' ocupa esa casilla.'
              : 'Casilla bloqueada u ocupada; elige otro destino.')
            : 'Orden prevista. Toca o haz clic otra vez para confirmar; Esc cancela.');
          return;
        }
        const exact=planned.exact;
        setPlanned(null);
        // The executed order must not leave a stale hover verdict behind
        // (e.g. «Sin ruta» on the cell the officer now occupies).
        setHover(null);
        if(action.kind==='move'){
          requestMove(action.cell as string,realtime?exact:null);
          return;
        }
      }
      if(action.kind==='move'){
        requestMove(action.cell as string,realtime?pickFreePoint(event.clientX,event.clientY):null);
        return;
      }
      if(action.kind==='blocked'){
        setLastNotice('move');
        const contact='cell' in action?knownHostileAt.get(action.cell as string):undefined;
        setMoveNotice(contact?'Contacto hostil: '+contact.label+' ocupa esa casilla; el equipo no se mueve.'
          :'Casilla bloqueada u ocupada; el equipo no se mueve.');
        return;
      }
      if(action.kind==='use'&&runStationOrder(action.order as StationOrder)){closeStationContext();return;}
      if(action.kind==='use'||action.kind==='approach'){
        const moved=action.kind==='approach'
          ? requestMove(action.cell as string,null)
          : false;
        if(moved&&action.order&&selectedUnit){
          setPendingOrder({officerId:selectedUnit.id,order:action.order as StationOrder});
          closeStationContext();
        }
        return;
      }
    }
    if (start.dragged || isSelectionDrag(start.start, end))
      setSelected(previous => selectOfficerRectangle(roster, previous, start.start, end, start.additive));
    else
      setSelected(previous => selectOfficer(roster, previous, start.target, start.additive));
  };
  const cancelGesture = () => { gesture.current = null; setMarquee(null); };
  const rootBounds = svg.current?.getBoundingClientRect();
  const marqueeStyle = marquee && rootBounds ? {
    left: Math.min(marquee.start.x, marquee.end.x) - rootBounds.left,
    top: Math.min(marquee.start.y, marquee.end.y) - rootBounds.top,
    width: Math.abs(marquee.start.x - marquee.end.x),
    height: Math.abs(marquee.start.y - marquee.end.y),
  } : undefined;

  // A/B fallback is development-only and contains exactly the old draw order.
  // This changes paint ownership, never the canonical grid, LOS or controls.
  const legacyDepthOrder=import.meta.env.DEV && typeof window!=='undefined' &&
    Boolean((window as typeof window&{__k47LegacyDepthOrder?:boolean})
      .__k47LegacyDepthOrder);
  return <div className="ground-squad" data-testid="ground-squad-selection">
    {<div className="ground-squad-viewbar">
      <span>VISTA PLANETARIA · {followSquad ? 'SEGUIMIENTO'
        : sectorMode ? 'SECTOR '+overviewSector.toUpperCase() : 'MAPA COMPLETO'}{realtime?' · LIBRE BETA':''}{groupFrame&&!groupFrame.fits?' · EQUIPO DISPERSO':''}</span>
      <button type="button" data-testid="ground-camera-toggle" aria-pressed={followSquad}
        onClick={() => {
          const enteringMap=followSquad;
          setFollowSquad(!enteringMap);
          setOverviewSector(enteringMap&&compact?'west':'all');
        }}>
        {followSquad ? compact ? 'Examinar mapa' : 'Mapa completo' : 'Seguir equipo'}
      </button>
      {objectiveEdge&&knownObjective&&panEnabled&&!combat&&
        <button type="button" className="ground-objective-focus" data-testid="ground-objective-focus"
          disabled={disabled||animating||moveMode}
          aria-label="Centrar cámara en el objetivo"
          onClick={()=>{
            const target=tile(knownObjective.x,knownObjective.y);
            // Reuse the same explored-world clamp as the arrow keys.
            // No movement order, changes to fog, or new inspection mode.
            setCameraPan(clampPan({x:target.x-cameraWidth/2-cameraX0,
              y:target.y-cameraHeight/2-cameraY0}));
          }}>Centrar objetivo</button>}
      {onEmergencyReturn&&<button type="button" className="ground-emergency-return" data-testid="ground-emergency-return"
        aria-expanded={confirmEvac} disabled={disabled||animating} onClick={()=>setConfirmEvac(open=>!open)}>Evacuar</button>}
      {compact&&!followSquad&&<label className="ground-squad-sector-picker">
        <span>Examinar</span>
        <select data-testid="ground-map-sector" aria-label="Examinar sector del mapa"
          value={overviewSector}
          onChange={event=>setOverviewSector(event.target.value as 'all'|'west'|'center'|'east')}>
          <option value="all">Todo el mapa</option>
          <option value="west">Zona oeste</option>
          <option value="center" disabled={!sectorDiscovered(7,11)}>
            Zona central
          </option>
          <option value="east" disabled={!sectorDiscovered(12,scene.width-1)}>
            Zona este
          </option>
        </select>
      </label>}
    </div>}
    <div className="ground-squad-viewport" ref={viewportRef}>
      <svg ref={svg} data-testid="ground-squad-board" viewBox={cameraView}
        data-camera-pan={Math.round(appliedPan.x)+','+Math.round(appliedPan.y)}
        data-group-follow={groupFrame?'on':'off'}
        data-group-frame-fits={groupFrame?(groupFrame.fits?'true':'false'):undefined}
        className={focused ? 'ground-squad-board-focused' : undefined} tabIndex={0}
        preserveAspectRatio="xMidYMid meet" role="img" onKeyDown={onBoardKeyDown}
        aria-label="Vista elevada del puesto planetario, con los tres oficiales desplegados"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={cancelGesture}
        onLostPointerCapture={cancelGesture} onPointerLeave={()=>setHover(null)}
        data-hover-action={hoverPreview?(hoverPreview.ok?'allowed':'blocked'):undefined}
        onContextMenu={event => {
          event.preventDefault();
          if(realtime&&event.shiftKey)return;
          // Right click is an explicit movement order, even when a passive
          // wayfinding plaque overlaps the floor cell. Station disclosure
          // belongs to primary tap/held touch, never steals this input.
          closeStationContext();
          setLootTarget(null);
          requestMove(pickGroundCell(event.clientX,event.clientY),
            realtime?pickFreePoint(event.clientX,event.clientY):null);
        }}>
        <defs>
          <marker id="ground-patrol-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10Z" fill="#ffd2a0"/>
          </marker>
          {/* One material coordinate system across the whole explored
              installation. Tile IDs and all movement math stay identical. */}
          <linearGradient id="ground-continuous-colony"
            gradientUnits="userSpaceOnUse" x1="210" y1="105" x2="870" y2="555">
            <stop stopColor="#71877b"/>
            <stop offset=".5" stopColor="#526e67"/>
            <stop offset="1" stopColor="#354f54"/>
          </linearGradient>
          <linearGradient id="ground-continuous-outside"
            gradientUnits="userSpaceOnUse" x1="180" y1="200" x2="1180" y2="660">
            <stop stopColor="#66796b"/>
            <stop offset=".53" stopColor="#526a62"/>
            <stop offset="1" stopColor="#3b4d4b"/>
          </linearGradient>
          <linearGradient id="ground-continuous-wallstone"
            gradientUnits="userSpaceOnUse" x1="170" y1="175" x2="1120" y2="550">
            <stop stopColor="#354a4b"/>
            <stop offset="1" stopColor="#20383f"/>
          </linearGradient>
        </defs>
        {/* The planetary surround is a separate material from opaque
            uncharted map cells. The map remains legible beyond the lit area
            instead of looking like a small floating island. Paint only:
            known positions, picking and LOS are unchanged. */}
        <rect data-testid="ground-fog-seamless-surround"
          x="-72" y="0" width="1280" height="640"
          fill="url(#ground-surround-gradient)"
          pointerEvents="none" aria-hidden="true"/>
        {/* Away Team direction: the same uniform regolith texture continues
            past the grid to every frame edge, so the outpost sits IN a planet
            rather than on an island in a void. Identical everywhere, it
            discloses nothing; patterns are defined in the fog layer. */}
        <g data-testid="ground-surround-terrain-texture" pointerEvents="none" aria-hidden="true">
          <rect x="-72" y="0" width="1280" height="640" fill="url(#ground-undiscovered-rocks)"/>
          <rect x="-72" y="0" width="1280" height="640" fill="url(#ground-undiscovered-specks)"/>
        </g>
        {/* Draw the non-interactive planet ABOVE the opaque uniform fog
            undercoat but BELOW every canonical tile/unknown fog polygon.
            Previously the full-screen fog rect buried all authored cliffs,
            distant mountain layers and moon: a black floating board. No
            unpublished grid geometry or stations can show through fog. */}
        <GroundPlanetBackdrop />
        {/* Shared undercoat covers tiny raster seams between neighboring
            diamonds. This is *below* fog and authored scenery, and cannot
            reveal unseen objects or intercept a grid interaction. */}
        {STATIC_GROUND_TILES}
        {/* One canonical WebGL environment canvas. The old stacking order is
            available ONLY for genuine browser A/B, never as a second canvas. */}
        {legacyDepthOrder&&<GroundLandingCourt3D
          explored={displayedFog.explored} visible={displayedFog.visible}/>}
        <GroundColonyFloor explored={displayedFog.explored}
          visible={displayedFog.visible} separatePlatform={!legacyDepthOrder}/>
        {/* In production, composed 3D buildings now paint AFTER ground
            dressing. The irreplaceable four-cell transfer deck paints above
            the 3D floor, while fog, stations and officers remain uppermost.
            WebGL fallback still leaves the complete floor and deck intact. */}
        {!legacyDepthOrder&&<>
          <GroundLandingCourt3D explored={displayedFog.explored}
            visible={displayedFog.visible} architectureOnly/>
          <GroundRescueBayDeck explored={displayedFog.explored}
            visible={displayedFog.visible} layer="overlay"/>
        </>}
        {/* Directional cast shadows (sun at the upper-right) on the floor,
            under every building. One group opacity: overlaps never double. */}
        {walkable.length>0&&<path data-testid="ground-walkable-area"
          data-walkable-cells={walkable.join(' ')} pointerEvents="none" aria-hidden="true"
          className="ground-walkable-area"
          d={walkable.map(key=>{const [x,y]=key.split(',').map(Number);return insetDiamond(tile(x,y));}).join('')}/>}
        <g data-testid="ground-cast-shadows" pointerEvents="none" opacity=".5" fill="#02080c">
          {castShadows.map(shadow=><polygon key={shadow.key} data-shadow-cell={shadow.key}
            points={shadow.points.map(p=>p.x+','+p.y).join(' ')}/>)}
        </g>
        {/* Optional world-space 3D volume: the SVG tiles/units remain authoritative,
            and the original vector architecture remains a graphics fallback. */}
        <GroundArchiveVolume3D explored={displayedFog.explored} visible={displayedFog.visible} />
        <GroundColonyWalls explored={displayedFog.explored} visible={displayedFog.visible} />
        <GroundColonyFixtures explored={displayedFog.explored} visible={displayedFog.visible} />
        <GroundCurbPlanters explored={displayedFog.explored} visible={displayedFog.visible} />
        <GroundWildSectorScenery explored={displayedFog.explored} visible={displayedFog.visible} />
        {/* One world-space material, rather than checkerboard colors per
            undiscovered tile. Fog is still derived ONLY from explored cells,
            never unseen walls, mission objects or combat data. */}
        <g data-testid="ground-fog-layer" pointerEvents="none">
          <defs>
            {/* Exterior atmosphere remains independent of the charted map.
                Unknown cells use their own opaque world-space material. */}
            <radialGradient id="ground-surround-gradient"
              gradientUnits="userSpaceOnUse" cx="535" cy="265" r="790"
              gradientTransform="matrix(1 0 0 .82 0 30)">
              <stop stopColor="#4a5d56"/>
              <stop offset=".32" stopColor="#3e524e"/>
              <stop offset=".7" stopColor="#2c4143"/>
              <stop offset="1" stopColor="#1c3038"/>
            </radialGradient>
            {/* Opaque neutral chart cells: show the extent of the map,
                not any hidden terrain type, feature, route or actor. */ }
            <radialGradient id="ground-undiscovered-gradient"
              gradientUnits="userSpaceOnUse" cx="535" cy="265" r="790"
              gradientTransform="matrix(1 0 0 .82 0 30)">
              <stop stopColor="#263a42"/>
              <stop offset=".55" stopColor="#1c2e37"/>
              <stop offset="1" stopColor="#14232d"/>
            </radialGradient>
            {/* Two coprime periods avoid a visible wallpaper repeat. */}
            <pattern id="ground-undiscovered-rocks" patternUnits="userSpaceOnUse"
              width="233" height="119">
              <path d="M14 30q14-9 27-3t21-5M131 84q12-8 24-2t16-4M188 22q8-5 16-1"
                fill="none" stroke="#0c1c22" strokeWidth="2" strokeLinecap="round" opacity=".2"/>
              <path d="M16 32q13-8 25-2M133 86q11-7 22-2" fill="none"
                stroke="#88a497" strokeWidth=".8" opacity=".09"/>
              <ellipse cx="66" cy="70" rx="10" ry="4.8" fill="#0d1e24" opacity=".18"/>
              <ellipse cx="64" cy="68" rx="6.5" ry="2.8" fill="#7f9686" opacity=".08"/>
              <ellipse cx="203" cy="99" rx="6" ry="3" fill="#0d1e24" opacity=".16"/>
              <ellipse cx="105" cy="17" rx="4" ry="2" fill="#0d1e24" opacity=".14"/>
            </pattern>
            <pattern id="ground-undiscovered-specks" patternUnits="userSpaceOnUse"
              width="97" height="53">
              <ellipse cx="11" cy="41" rx="1.8" ry="1" fill="#9aa88f" opacity=".13"/>
              <ellipse cx="58" cy="12" rx="1.4" ry=".8" fill="#9aa88f" opacity=".12"/>
              <ellipse cx="80" cy="35" rx="2.1" ry="1.1" fill="#0c1b21" opacity=".24"/>
              <ellipse cx="34" cy="24" rx="1.2" ry=".7" fill="#0c1b21" opacity=".22"/>
              <path d="M70 50l1.5-4M73 50l.5-5M43 9l1.5-3.5" stroke="#6f8a6f"
                strokeWidth=".8" opacity=".16"/>
            </pattern>
          </defs>
          {/* The compound silhouette is painted first, covering subpixel
              hairlines between neighboring diamonds with the SAME gradient.
              No second geometry, object or navigational cells are exposed. */}
          <path data-testid="ground-undiscovered-continuous-field"
            d={sceneTiles.filter(cell=>!displayedFog.explored.has(cell.key))
              .map(cell=>'M'+tileShape(cell.x,cell.y).trim()
                .replace(/\\s+/g,'L')+'Z').join(' ')}
            fill="url(#ground-undiscovered-gradient)"
            pointerEvents="none"/>
          {sceneTiles.filter(cell=>!displayedFog.visible.has(cell.key)).map(cell=>{
            const remembered=displayedFog.explored.has(cell.key);
            return <g key={cell.key} data-fog-terrain={cell.key}>
              <polygon data-fog-cell={cell.key}
                data-fog-state={remembered?'remembered':'unknown'}
                points={tileShape(cell.x,cell.y)}
                fill={remembered?'#2f4b4c':'url(#ground-undiscovered-gradient)'}
                fillOpacity={remembered?.5:1}
                stroke={remembered?'#8aaba4':'#76969f'} strokeOpacity={remembered?.045:.28}
                strokeWidth="1" />
            </g>;
          })}
          {/* Uncharted ground reads as planetary terrain, not an empty void.
              One uniform, world-space repeating texture over every unknown
              cell: identical everywhere, so it discloses no wall, station,
              route or occupant before exploration. */}
          <path data-testid="ground-undiscovered-terrain-texture"
            d={sceneTiles.filter(cell=>!displayedFog.explored.has(cell.key))
              .map(cell=>'M'+tileShape(cell.x,cell.y).trim()
                .replace(/\s+/g,'L')+'Z').join(' ')}
            fill="url(#ground-undiscovered-rocks)" pointerEvents="none"/>
          <path data-testid="ground-undiscovered-terrain-specks"
            d={sceneTiles.filter(cell=>!displayedFog.explored.has(cell.key))
              .map(cell=>'M'+tileShape(cell.x,cell.y).trim()
                .replace(/\s+/g,'L')+'Z').join(' ')}
            fill="url(#ground-undiscovered-specks)" pointerEvents="none"/>
        </g>
        {/* Continuous weather, not gameplay geography: these soft world-space
            bands cross both shrouded and discovered cells. They add atmosphere
            without exposing a wall, station or path before exploration. */}
        <g data-testid="ground-shared-atmospheric-haze"
          pointerEvents="none" aria-hidden="true">
          <defs>
            <radialGradient id="ground-haze-amber">
              <stop stopColor="#d9ac7c" stopOpacity=".16"/>
              <stop offset="1" stopColor="#d9ac7c" stopOpacity="0"/>
            </radialGradient>
            <radialGradient id="ground-haze-cold">
              <stop stopColor="#8cc6c4" stopOpacity=".13"/>
              <stop offset="1" stopColor="#8cc6c4" stopOpacity="0"/>
            </radialGradient>
          </defs>
          <ellipse cx="714" cy="267" rx="450" ry="208"
            fill="url(#ground-haze-amber)"/>
          <ellipse cx="230" cy="480" rx="420" ry="176"
            fill="url(#ground-haze-cold)"/>
          <path d="M-72 538Q134 516 313 543T695 529T1128 542
            M-72 580Q108 556 332 585T745 574T1208 582"
            stroke="#a3c1b1" strokeOpacity=".07"
            strokeWidth="5" fill="none"/>
        </g>
        {/* Known elevated station equipment must remain above the ground
            fog: an unknown neighboring tile can cover its mast while leaving
            the high dish floating in empty sky. Each parent station already
            uses the canonical explored/visible sets to hide unknown targets
            and dim remembered ones; only its paint order changes. */}
        <GroundColonyStations explored={displayedFog.explored} visible={displayedFog.visible}
          objectiveId={missionTargetId}
          labelFrame={focused?{left:cameraX,width:cameraWidth}:undefined}
          verticalFrame={!compact&&followSquad
            ? {top:cameraY,height:cameraHeight}:undefined} />
        {/* Fallen contacts are derived from replay, never from an animation
            or separate save. Keep them out of the living actor/pick layers.
            Hide during the transient fall to avoid a doubled sprite. */}
        <g pointerEvents="none" aria-hidden="true" data-testid="ground-fallen-contacts">
          {fallenContacts.filter(contact=>displayedFog.visible.has(contact.x+','+contact.y)&&
            !shotPlayback.some(shot=>shot.lethal&&!shot.enemy&&shot.target===contact.id))
            .map(contact=><GroundFallenContact key={contact.id} contact={contact}/>)}
        </g>
        {/* Contact view cones: passive floor tint, under every unit and label. */}
        <g pointerEvents="none" aria-hidden="true" data-testid="ground-hostile-watch">
          {watchedCells.map(watch=><g key={watch.id} data-testid={'ground-hostile-watch-'+watch.id}
            data-cells={watch.cells.map(cell=>cell.x+','+cell.y).join(' ')}>
            {watch.cells.map(cell=><polygon key={cell.x+','+cell.y} points={tileShape(cell.x,cell.y)}
              className="ground-hostile-watch-cell" fill="#ff4a3d" fillOpacity=".26" stroke="#ff8a7a"
              strokeOpacity=".85" strokeWidth="1.5" strokeDasharray="6 4"/>)}
          </g>)}
          {patrolHints.map(({hostile,next})=>{
            const from=tile(hostile.x,hostile.y), to=tile(next.x,next.y), step=HOSTILE_STEP[next.heading];
            const walks=next.x!==hostile.x||next.y!==hostile.y;
            const ahead=step?tile(next.x+step.x*.42,next.y+step.y*.42):to;
            return <g key={'next-'+hostile.id} data-testid={'ground-hostile-next-'+hostile.id}
              data-cell={next.x+','+next.y} data-heading={next.heading} className="ground-hostile-next">
              <title>{hostile.label+(walks?' patrulla hacia aquí':' gira')+' tras la próxima orden'}</title>
              {walks&&<><polygon points={tileShape(next.x,next.y)} fill="none" stroke="#ffd2a0"
                strokeOpacity=".9" strokeWidth="2" strokeDasharray="3 5"/>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#ffd2a0" strokeOpacity=".8"
                  strokeWidth="2" strokeDasharray="3 5"/></>}
              <line x1={to.x} y1={to.y} x2={ahead.x} y2={ahead.y} stroke="#ffd2a0" strokeWidth="3"
                strokeLinecap="round" markerEnd="url(#ground-patrol-arrow)"/>
            </g>;
          })}
        </g>
        {/* Detected caches: passive art on walkable floor; picking stays on cells. */}
        <g pointerEvents="none" data-testid="ground-caches">
          {caches.map(cache=>{
            const at=tile(cache.x,cache.y);
            return <g key={cache.id} data-testid={'ground-cache-'+cache.id} data-cell={cache.x+','+cache.y}
              aria-label={cache.label} transform={`translate(${at.x} ${at.y})`}>
              <ellipse cx="0" cy="4" rx="17" ry="7" fill="#06131a" opacity=".5"/>
              <path d="M-13 -4 0 -11 13 -4 0 3Z" fill="#5c6f6a" stroke="#e4c990" strokeWidth="1.2"/>
              <path d="M-13 -4v8l13 7V3Z" fill="#33433f" stroke="#e4c990" strokeWidth="1.2"/>
              <path d="M13 -4v8L0 11V3Z" fill="#41534e" stroke="#e4c990" strokeWidth="1.2"/>
              <path d="M-6.5 -7.5 6.5 -.5" stroke="#e4c990" strokeWidth="1.4"/>
              <g transform="translate(0 -26)">
                <rect x="-24" y="-8" width="48" height="15" rx="2" fill="#10262e" stroke="#e4c990"/>
                <text y="3" textAnchor="middle" fill="#f3d697" fontSize="9" fontWeight="700" letterSpacing=".5">ALIJO</text>
              </g>
            </g>;
          })}
        </g>
        {realtime && <g data-testid="ground-route-preview-layer" pointerEvents="none" aria-hidden="true">
          {groundRoutePreviews(officers,selected,displayedFog.explored).map(preview=>{
            const signature=routeSignature(squad.findIndex(o=>o.id===preview.id));
            const points=preview.points.map(p=>tile(p.x,p.y));
            const end=points[points.length-1];
            const line=points.map(p=>p.x+','+p.y).join(' ');
            return <g key={preview.id} data-testid={'ground-route-preview-'+preview.id}
              data-route-complete={preview.complete}>
              <polyline points={line} fill="none" stroke="#091b25" strokeWidth="5"
                strokeLinecap="round" strokeLinejoin="round" opacity=".85"/>
              <polyline data-route-ink="" points={line} fill="none" stroke={signature.color} strokeWidth="2.5"
                strokeDasharray={signature.dash} strokeLinecap="round" strokeLinejoin="round" opacity=".92"/>
              {preview.complete && <circle cx={end.x} cy={end.y} r="6"
                fill="#142e38" stroke={signature.color} strokeWidth="2"/>}
            </g>;
          })}
        </g>}
        {/* Classic mode: like the realtime routes, the confirmed order stays
            visible while the officer walks: remaining route + destination. */}
        {!realtime && walks.map(walking=>{
          const walkPose=walkPoses.get(walking.officerId);
          if(!walkPose)return null;
          const index=squad.findIndex(o=>o.id===walking.officerId);
          const signature=routeSignature(index<0?0:index);
          const at=walking.path.findIndex(cell=>cell.x===walkPose.gridX&&cell.y===walkPose.gridY);
          const rest=walking.path.slice(Math.max(at,0)+1).map(cell=>tile(cell.x,cell.y));
          const goal=walking.path[walking.path.length-1];
          const end=tile(goal.x,goal.y);
          const line=[{x:walkPose.x,y:walkPose.y},...rest].map(p=>p.x+','+p.y).join(' ');
          return <g key={walking.officerId} data-testid="ground-classic-route" data-officer={walking.officerId}
            data-destination={goal.x+','+goal.y} pointerEvents="none" aria-hidden="true">
            <polyline points={line} fill="none" stroke="#091b25" strokeWidth="5"
              strokeLinecap="round" strokeLinejoin="round" opacity=".85"/>
            <polyline points={line} fill="none" stroke={signature.color} strokeWidth="2.5"
              strokeDasharray={signature.dash} strokeLinecap="round" strokeLinejoin="round" opacity=".92"/>
            <polygon className="ground-classic-route-goal" points={tileShape(goal.x,goal.y)}
              fill={signature.color} fillOpacity=".16" stroke={signature.color} strokeWidth="2"/>
            <circle cx={end.x} cy={end.y} r="6" fill="#142e38" stroke={signature.color} strokeWidth="2"/>
          </g>;
        })}
        {hoverPreview && <g data-testid="ground-move-preview" pointerEvents="none" aria-hidden="true"
          data-preview={hoverPreview.ok?'allowed':'blocked'} data-preview-mode={hoverPreview.mode}
          data-preview-target={hoverPreview.target??undefined}>
          {hoverPreview.paths.map((path,index)=><polyline key={index}
            data-testid="ground-move-preview-path"
            points={path.map(point=>{const p=tile(point.x,point.y);return p.x+','+p.y;}).join(' ')}
            fill="none" stroke="#7ce8a4" strokeWidth="3" strokeDasharray="6 5"
            strokeLinecap="round" strokeLinejoin="round" opacity=".9"/>)}
          {/* Group orders: where each officer will stand on arrival. */}
          {hoverPreview.paths.length>1&&hoverPreview.paths.map((path,index)=>{
            const end=path.at(-1)!,p=tile(end.x,end.y);
            return <circle key={'slot-'+index} data-testid="ground-move-preview-slot"
              data-cell={end.x+','+end.y} cx={p.x} cy={p.y} r="5"
              fill="#0b1e2a" stroke="#9cf5bf" strokeWidth="2"/>;
          })}
          {hoverPreview.target&&(()=>{const [x,y]=hoverPreview.target.split(',').map(Number);
            return <polygon data-testid="ground-move-preview-target" points={tileShape(x,y)}
              fill={hoverPreview.ok?'#5fd88f':'#ff5a4f'} fillOpacity=".3"
              stroke={hoverPreview.ok?'#9cf5bf':'#ff8a80'} strokeWidth="2.5"/>;})()}
          {hoverPreview.stationCell&&(()=>{const [x,y]=hoverPreview.stationCell.split(',').map(Number);
            return <polygon data-testid="ground-move-preview-station" points={tileShape(x,y)}
              fill="none" stroke={hoverPreview.ok?'#9cf5bf':'#ff8a80'} strokeWidth="2.5"
              strokeDasharray="5 4"/>;})()}
          {hoverPreview.anchor&&(()=>{const [x,y]=hoverPreview.anchor.split(',').map(Number);
            const p=tile(x,y),w=Math.max(52,hoverPreview.label.length*6.6+16);
            // A visible contact stands on its own cell: lift the verdict above
            // its sprite and name plate instead of drawing under the art.
            const lift=knownHostileAt.has(hoverPreview.anchor)
              ? -GROUND_OFFICER_PLATES.art.plateY+22 : 30;
            // Near the camera edge the verdict slides inward to stay legible;
            // the target outline and the cell itself never move.
            const [viewX,,viewW]=cameraView.split(' ').map(Number);
            const labelX=viewW>w+8?Math.min(Math.max(p.x,viewX+w/2+4),viewX+viewW-w/2-4):p.x;
            return <g data-testid="ground-move-preview-label" data-shifted={labelX!==p.x||undefined}
              data-beats={(hoverPreview as {beats?:number}).beats}
              transform={'translate('+labelX+' '+(p.y-lift)+')'}>
              <rect x={-w/2} y="-11" width={w} height="17" rx="4" fill="#0b1e2a" fillOpacity=".92"
                stroke={hoverPreview.ok?'#9cf5bf':'#ff8a80'} strokeWidth="1.2"/>
              <text y="1" textAnchor="middle" className="ground-move-preview-text"
                fill={hoverPreview.ok?'#c9f9db':'#ffc2bd'}>{hoverPreview.label}</text>
            </g>;})()}
        </g>}
        {moveMode && <polygon data-testid="ground-keyboard-destination" points={tileShape(keyboardCell.x,keyboardCell.y)}
          fill="#e8d7a4" fillOpacity=".16" stroke="#e8ca82" strokeWidth="3" strokeDasharray="7 4"
          pointerEvents="none" />}
        {/* Officer cast shadows (lower-left, like the buildings) live in their
            own passive layer under every officer: inside a unit's group they
            would stretch its bounds and steal taps meant for a teammate. */}
        <g data-testid="ground-officer-cast-shadows" pointerEvents="none" aria-hidden="true">
          {units.map(unit=>{
            const pose = poseOf(unit.id);
            const point = pose ? {x:pose.x,y:pose.y} : unit;
            return <ellipse key={unit.id} data-testid={'ground-officer-cast-shadow-'+unit.id}
              cx={OFFICER_SHADOW.cx} cy={OFFICER_SHADOW.cy} rx={OFFICER_SHADOW.rx} ry={OFFICER_SHADOW.ry}
              transform={'translate('+point.x+' '+point.y+') rotate('+OFFICER_SHADOW.rotate+' '+
                OFFICER_SHADOW.cx+' '+OFFICER_SHADOW.cy+')'}
              fill="#02080c" opacity=".42"/>;
          })}
        </g>
        {orderGroundOfficersByDepth([...units,...visibleHostiles], realtime?null:[...walkPoses.values()]).map(unit => {
          if('hostile' in unit){
            const {hostile}=unit, step=HOSTILE_STEP[hostile.heading];
            const sensed='sensed' in unit&&unit.sensed;
            const side=step?isoSpriteSideFromPoints(hostile,{x:hostile.x+step.x,y:hostile.y+step.y}):null;
            // An alerted contact says so on its plate: it investigates, not fighting.
            const alerted=!combat&&!!hostile.alerted;
            const name=hostile.label.split(' ').at(-1)!+(sensed?' · sensor':'')+(alerted?' · alerta':''),
              width=Math.max(34,name.length*6.4+14);
            return <g key={unit.id} data-testid={'ground-hostile-'+hostile.id}
              data-hostile-id={hostile.id} data-grid-x={hostile.x} data-grid-y={hostile.y}
              data-heading={hostile.heading} data-hp={hostile.hp} data-sensed={sensed?'true':undefined}
              data-alerted={alerted?'true':undefined}
              className={'ground-hostile'+(sensed?' ground-hostile-sensed':'')+(alerted?' ground-hostile-alerted':'')} opacity={sensed?.72:undefined}
              transform={'translate('+unit.x+' '+unit.y+')'} pointerEvents="none">
              <title>{hostile.label+(sensed?' · lectura del escáner científico':'')+(alerted?' · alerta: investiga de dónde vino el ruido':'')}</title>
              <ellipse cx={OFFICER_SHADOW.cx} cy={OFFICER_SHADOW.cy} rx={OFFICER_SHADOW.rx} ry={OFFICER_SHADOW.ry}
                transform={'rotate('+OFFICER_SHADOW.rotate+' '+OFFICER_SHADOW.cx+' '+OFFICER_SHADOW.cy+')'}
                fill="#02080c" opacity=".42"/>
              <ellipse rx="17" ry="8" cy="9" fill="#ff5a4f" fillOpacity=".16"
                stroke="#ff7a6b" strokeWidth="2" strokeDasharray="5 3"/>
              <g transform={'translate(0 9) scale('+GROUND_OFFICER_ART_SCALE+') translate(0 -9)'}>
                <foreignObject x="-27" y="-72" width="54" height="80"
                  transform={side==='left'?'scale(-1 1)':undefined}>
                  <div aria-hidden="true" data-testid={'ground-hostile-art-'+hostile.id} style={{
                    width:'100%',height:'100%',
                    backgroundImage:'url("'+hostileIdleArt[hostile.id]+'")',
                    backgroundRepeat:'no-repeat',
                    backgroundSize:(WALK_ATLAS.columns*100)+'% '+(WALK_ATLAS.rows*100)+'%',
                    backgroundPosition:'0% 0%',
                  }}/>
                </foreignObject>
              </g>
              <g className="ground-hostile-plate"
                transform={'translate(0 '+GROUND_OFFICER_PLATES.art.plateY+')'}>
                <rect x={-width/2} y="-10" width={width} height="15" rx="3"
                  fill="#2a0d10" fillOpacity=".92" stroke="#ff7a6b" strokeWidth="1"/>
                <path d="M-3 5L0 8L3 5" fill="#2a0d10" stroke="#ff7a6b" strokeWidth=".8"/>
                <text y="0" textAnchor="middle" className="ground-unit-name ground-hostile-name">{name}</text>
                {combat&&hostile.hp!==undefined&&<g data-testid={'ground-hostile-hp-'+hostile.id}>
                  {Array.from({length:2},(_,i)=><rect key={i} x={-9+i*10} y="-19" width="8" height="4" rx="1"
                    fill={i<hostile.hp!?'#ff7a6b':'#3a1a1d'} stroke="#ff7a6b" strokeWidth=".6"/>)}
                </g>}
              </g>
            </g>;
          }
           // Keep fallback-uniform colours tied to identity, not painter order.
           const index = squad.findIndex(officer => officer.id === unit.id);
          const active = selected.includes(unit.id);
          const artReady = readyArt.has(unit.id);
          const artUrl = officerIdleArt[unit.id];
          const walkUrl = officerWalkArt[unit.id];
          const moving = realtime ? realtimeMovingIds.includes(unit.id) :
            walks.some(walk=>walk.officerId===unit.id) && walkPoses.has(unit.id);
          const showWalk = moving && readyWalk.has(unit.id);
          const firing=shotPlayback.filter(shot=>!shot.enemy&&shot.shooter===unit.id).at(-1);
          const fireUrl=firing?fireAssets(unit.id):null;
          const showFire=!!firing&&!!fireUrl;
          // Only blend two decoded assets in realtime mode. A missing asset
          // must keep the existing immediate idle/proxy fallback.
          const blendWalk = realtime && artReady && readyWalk.has(unit.id) && !!walkUrl;
          // Prefer the current real segment, then the last known lateral
          // side; vertical segments and arrival must not flip the art.
          const walkSide = realtime ? unit.routeSide ?? lastFacing.get(unit.id) ?? null
            : poseOf(unit.id)?.side ?? classicFacing.get(unit.id) ?? null;
          const pose = poseOf(unit.id);
          const point = pose ? {x:pose.x,y:pose.y} : unit;
          const frame = realtime ? (moving ? realtimeWalkFrames[unit.id] ?? 0 : 0) :
            pose ? pose.frame : 0;
          // Camera-aligned identity plaques remain visual only; the original
          // player selection targets and projection are unchanged.
          const callSign=unit.name.split(' ')[0];
          // The crew rail always exposes full names. In the world only the
          // selected/hovered officer needs the full plaque; all other crew
          // retain a compact initial tied to their real SVG unit.
          const plateWidth=Math.max(31,callSign.length*6.4+12);
          const plateY=GROUND_OFFICER_PLATES[artReady||showWalk?'art':'proxy'].plateY;
          return <g key={unit.id} data-testid={'ground-unit-' + unit.id}
            data-officer-id={unit.id} data-proj-x={point.x} data-proj-y={point.y}
            data-grid-x={Math.round(unit.gridX)} data-grid-y={Math.round(unit.gridY)}
            data-world-x={unit.gridX.toFixed(3)} data-world-y={unit.gridY.toFixed(3)}
            data-heading={unit.heading}
            data-walk-phase={moving?'moving':'idle'} data-walk-frame={frame}
            data-walk-facing={walkSide??'neutral'}
            data-walk-atlas-ready={readyWalk.has(unit.id)}
            transform={'translate(' + point.x + ' ' + point.y + ')'}
            className={active ? 'ground-unit is-selected' : 'ground-unit'}>
            <circle r="27" cy="-7" fill="transparent" />
            <ellipse rx="13" ry="6" cy="10" fill="#081821" opacity=".85" />
            <ellipse rx="17" ry="8" cy="9" fill="none" stroke={active ? '#e8ca82' : '#69949b'}
              strokeWidth={active ? 3 : 1.5} />
            {/* Reduce art-only size to match the larger colony's building
                scale. Keep the world pivot, selection ring and tap hitbox in
                canonical coordinates; zoom, walking and grid picking stay
                unchanged. */}
            <g data-testid={'ground-officer-visible-art-'+unit.id}
              transform={'translate(0 9) scale('+GROUND_OFFICER_ART_SCALE+') translate(0 -9)'}
              pointerEvents="none">
            <g data-testid={'ground-officer-proxy-' + unit.id} opacity={artReady || showWalk || showFire ? 0 : 1}>
            <path d="M-12 3 L-10 -12 Q0 -20 10 -12 L12 3 Q0 10 -12 3Z"
              fill={['#9c6c4e','#607a87','#517c76'][index % 3]} stroke="#bbd0ca" strokeWidth="1.3" />
            <path d="M-7 -10 L0 -5 7 -10" fill="none" stroke="#ead7ab" strokeWidth="2" />
            <circle cx="0" cy="-18" r="8" fill="#d4ae8c" stroke="#e4c4a0" strokeWidth="1.2" />
            <path d="M-8 -18 Q-7 -30 2 -27 Q9 -25 8 -18 Q1 -23 -8 -18Z" fill="#28373b" />
            </g>
            {artUrl && <image data-testid={'ground-officer-sprite-' + unit.id}
              data-asset-state={artReady ? 'loaded' : 'fallback'}
              className={blendWalk?'ground-officer-idle-blend'+(showWalk?' is-walking':''):undefined}
              transform={walkSide==='left'?'scale(-1 1)':undefined}
              href={artUrl} x="-27" y="-72" width="54" height="80"
              preserveAspectRatio="xMidYMax meet" pointerEvents="none"
              opacity={artReady && !showWalk && !showFire ? 1 : 0}
              onLoad={() => setReadyArt(previous => new Set(previous).add(unit.id))}
              onError={() => setReadyArt(previous => {
                if (!previous.has(unit.id)) return previous;
                const next = new Set(previous); next.delete(unit.id); return next;
              })} />}
            {(showWalk||blendWalk) && <foreignObject
              data-testid={'ground-officer-walk-'+unit.id}
              className={blendWalk?'ground-officer-walk-blend'+(showWalk?' is-walking':''):undefined}
              opacity={showWalk&&!showFire?1:0}
              transform={walkSide==='left'?'scale(-1 1)':undefined}
              x="-27" y="-72" width="54" height="80" pointerEvents="none">
              <div aria-hidden="true" style={{
                width:'100%',height:'100%',
                backgroundImage:'url("'+walkUrl+'")',
                backgroundRepeat:'no-repeat',
                backgroundSize:(WALK_ATLAS.columns*100)+'% '+(WALK_ATLAS.rows*100)+'%',
                backgroundPosition:(frame%WALK_ATLAS.columns)*50+'% '+
                  Math.floor(frame/WALK_ATLAS.columns)*100+'%',
              }} />
            </foreignObject>}
            {firing&&fireUrl&&<GroundFirePose key={firing.id} url={fireUrl}
              left={firing.to.x<firing.from.x} officer={unit.id}/>}
            </g>
            {/* A stable, narrow selection silhouette. SVG <g> is not itself
                painted: its bounding-box midpoint otherwise falls through
                transparent R2 sprite pixels onto an underlying floor tile. The
                upper bound deliberately stops above the next officer's body
                in a stacked isometric column, avoiding false front-unit hits. */}
            <rect data-testid={'ground-officer-hit-'+unit.id}
              x="-18" y="-56" width="36" height="57" rx="7"
              fill="transparent" pointerEvents="all" />
            <g data-testid={'ground-officer-nameplate-'+unit.id}
              className="ground-officer-nameplate" pointerEvents="none"
              visibility={plateLayout&&!plateLayout.has(unit.id)?'hidden':'visible'}
              transform={'translate(0 '+plateY+')'}>
              <g data-testid={'ground-officer-nameplate-full-'+unit.id}
                className="ground-officer-nameplate-full">
                <rect x={-plateWidth/2} y="-10" width={plateWidth} height="15" rx="3"
                  fill="#0b1e2a" fillOpacity=".92"
                  stroke={active?'#f0ca80':'#659aad'} strokeWidth="1"/>
                <path d="M-3 5L0 8L3 5" fill="#0b1e2a"
                  stroke={active?'#f0ca80':'#659aad'} strokeWidth=".8"/>
                <text y="0" textAnchor="middle" className="ground-unit-name">{callSign}</text>
              </g>
              <g data-testid={'ground-officer-nameplate-initial-'+unit.id}
                className="ground-officer-nameplate-initial">
                <rect x="-9" y="-10" width="18" height="15" rx="5"
                  fill="#0b1e2a" fillOpacity=".76"
                  stroke="#709c9f" strokeWidth=".85"/>
                <text y="0" textAnchor="middle" className="ground-unit-name">
                  {callSign.charAt(0)}
                </text>
              </g>
            </g>
          </g>;
        })}
        <GroundShotEffects shots={shotPlayback}/>
        {objectiveEdge&&knownObjective&&!combat&&<g data-testid="ground-objective-edge"
          data-station={knownObjective.id} pointerEvents="none" aria-hidden="true"
          transform={`translate(${objectiveEdge.x} ${objectiveEdge.y}) scale(${objectiveEdge.scale})`}>
          <rect x="-45" y="-19" width="90" height="38" rx="6" fill="#10262e" fillOpacity=".91" stroke="#b69d6c"/>
          <g transform={`translate(0 -7) rotate(${objectiveEdge.angle})`}>
            <path d="M-9 -5L8 0 -9 5 -4 0Z" fill="#f3d697" stroke="#fdf0c0" strokeWidth=".7"/>
          </g>
          <text y="12" textAnchor="middle" fill="#f3d697" fontSize="10" fontWeight="700"
            letterSpacing=".4">{knownObjective.id==='relief-point'?'SOCORRO':knownObjective.id==='beam-out'?'EXTRACCIÓN':'OBJETIVO'}</text>
        </g>}
      </svg>
      {marqueeStyle && <div data-testid="ground-selection-marquee" className="ground-selection-marquee" style={marqueeStyle} />}
      {!combat&&!disabled&&!animating&&contextStation&&stationDetails&&
        <section className="ground-station-context" role="region" aria-label="Interacción de estación" data-testid="ground-station-context">
          <header><span><small>INTERACCIÓN DE CAMPO</small><strong>{contextStation.label}</strong></span>
            <button type="button" aria-label="Cerrar interacción" data-testid="ground-station-close" onClick={closeStationContext}>×</button></header>
          {transportContext&&<p>Regresará todo el equipo. Cualquier oficial operativo puede solicitar el transporte; tendrás que confirmar antes de partir.</p>}
          {transportContext&&!selectedUnit&&<div className="ground-transport-operators" role="group" aria-label="Oficial que solicita el transporte">
            {squad.filter(o=>!salvage||salvage.officers.some(unit=>unit.id===o.id&&unit.hp>0)).map(o=>
              <button type="button" key={o.id} data-testid={'ground-transport-select-'+o.id}
                onClick={()=>{setSelected([o.id]);setPlanned(null);setHover(null);setMoveMode(false);setQueueFor(null);}}>{o.name}</button>)}
          </div>}
          {fieldGear.includes('access-datapad')&&stationDetails.order==='recover-archive'&&
            <p className="ground-station-credentials" data-testid="ground-station-credentials">Credenciales del datapad: cualquier oficial puede procesarlo.</p>}
          {fieldGear.includes('field-medkit')&&stationDetails.order==='assist-civilians'&&
            <p className="ground-station-credentials" data-testid="ground-station-medkit">Botiquín de campaña: +1 a Medicina para atender a los civiles.</p>}
          {recommended&&<p><small>Especialista recomendado</small><strong>{recommended.name}</strong>
            <small>{stationDetails.label} base · {contextSkill(recommended.id)}/5</small></p>}
          {!selectedUnit||recommended&&selectedUnit.id!==recommended.id?
            recommended&&<button type="button" data-testid="ground-station-select-specialist" onClick={()=>{
              setSelected([recommended.id]);setPlanned(null);setHover(null);setMoveMode(false);setQueueFor(null);
            }}>Seleccionar a {recommended.name}</button>:null}
          {selectedUnit&&<p className="ground-station-operator">Operador: {selectedUnit.name}</p>}
          {(selectedUnit||!transportContext)&&<button type="button" className="ground-station-primary" data-testid="ground-station-use"
            disabled={!selectedUnit||(!contextAtHand&&!contextApproach)||
              !!(transportContext&&salvage&&!salvage.officers.some(o=>o.id===selectedUnit?.id&&o.hp>0))}
            onClick={()=>{
              if(!selectedUnit)return;
              if(contextAtHand){if(runStationOrder(stationDetails.order))closeStationContext();return;}
              if(contextApproach&&requestMove(contextApproach.x+','+contextApproach.y,null)){
                setPendingOrder({officerId:selectedUnit.id,order:stationDetails.order});closeStationContext();
              }
            }}>{contextAtHand?stationDetails.action:'Acercarse · '+stationDetails.action}</button>}
          <small>{!selectedUnit?'Elige un oficial para operar.':contextAtHand?'Estación al alcance.':contextApproach?'Se utilizará al llegar.':'No hay una ruta conocida disponible.'}</small>
        </section>}
      {truceTerms&&!termsClosed&&!combat&&!animating&&!contextStation&&!lootTarget&&
        <GroundTruceTerms terms={truceTerms} negotiatorName={officerName(truceTerms.negotiator)} disabled={disabled}
          onClose={()=>setTermsClosed(true)}
          onSettled={message=>{setLastNotice('move');setMoveNotice(message);}}/>}
      {confirmEvac&&onEmergencyReturn&&<section className="ground-station-context ground-emergency-context" role="dialog"
        aria-label="Evacuación de emergencia" data-testid="ground-emergency-context"
        onKeyDown={event=>{if(event.key==='Escape')setConfirmEvac(false);}}>
        <header><span><small>CÉLULA ENERGÉTICA · UN SOLO USO</small><strong>Evacuación de emergencia</strong></span>
          <button type="button" aria-label="Cerrar evacuación" onClick={()=>setConfirmEvac(false)}>×</button></header>
        <p>La célula alimenta el anclaje del transportador: todo el equipo vuelve al puente desde donde está, sin llegar a la plataforma.</p>
        {combat&&<p data-testid="ground-emergency-combat">Se abandona el combate: el equipo recogido durante el enfrentamiento se queda en tierra.</p>}
        <button type="button" autoFocus data-testid="ground-emergency-confirm" disabled={disabled}
          onClick={()=>{setConfirmEvac(false);setLastNotice('move');setMoveNotice(onEmergencyReturn());}}>Usar la célula y evacuar</button>
      </section>}
      {targetedCache&&!animating&&(()=>{
        const actor=selected.length===1?selected[0]:null;
        if(!actor)return <section className="ground-station-context" role="region" aria-label="Abrir alijo" data-testid="ground-cache-context">
          <header><span><small>ALIJO DETECTADO</small><strong>{targetedCache.label}</strong></span>
            <button type="button" aria-label="Cerrar alijo" onClick={()=>setCacheTarget(null)}>×</button></header>
          <p>Selecciona un oficial para abrirlo.</p>
          {squad.map(o=><button type="button" key={o.id} data-testid={'ground-cache-select-'+o.id}
            onClick={()=>{setSelected([o.id]);setPlanned(null);setHover(null);setMoveMode(false);setQueueFor(null);}}>{o.name}</button>)}
        </section>;
        const preview=targetedCache.preview(actor);
        const cell=targetedCache.x+','+targetedCache.y;
        return <div className="ground-combat-hud ground-resolved-loot-hud" data-testid="ground-cache-hud"
          role="region" aria-label="Alijo detectado">
          <GroundLootPanel key={actor+'-cache'} officer={actor} officerName={officerName(actor)}
            status="Alijo detectado" inCombat={false}
            sources={preview.ok?[{id:targetedCache.id,label:targetedCache.label,items:preview.items}]:[]}
            approaches={preview.reason==='too-far'&&!disabled?[{id:targetedCache.id,label:targetedCache.label,cell}]:[]}
            requestedSource={preview.ok?targetedCache.id:null} onCloseRequest={()=>setCacheTarget(null)}
            onApproach={target=>{
              setPlanned(null);setHover(null);
              const id=targetedCache.id;
              if(requestMove(target))setCacheTarget(id);
            }}
            recovered={targetedCache.recovered(actor)} disabled={disabled}
            onTake={(_source,item)=>targetedCache.take(actor,[item])}
            onTakeAll={(_source,items)=>targetedCache.take(actor,items)}/>
        </div>;
      })()}
      {(combat||salvage)&&!settling&&!animating&&!targetedCache&&(()=>{
        const actor=selected.length===1?selected[0]:null;
        const parley:{ok:boolean;radio?:boolean;reason?:string}=actor&&combat?combat.parley(actor):{ok:false,reason:'select-one'};
        const treat=actor&&combat?combat.treatTarget(actor):null;
        const lootView=combat?.phase==='squad'?combat:!combat?salvage:null;
        // A visible body can be approached with a real, explicit move order.
        // Especially useful on portrait screens where its cell may be clipped.
        const lootContacts=actor&&lootView?visibleBodies.filter(contact=>!targetedBody||contact.id===targetedBody.id):[];
        const lootSources=actor&&lootView?lootContacts.flatMap(contact=>{
          const preview=lootView.loot(actor,contact.id);
          return preview.ok?[{id:contact.id,label:contact.label,items:preview.items}]:[];
        }):[];
        const lootApproaches=actor&&lootView&&previewMove&&!disabled?lootContacts.flatMap(contact=>{
          if(lootView.loot(actor,contact.id).reason!=='too-far')return [];
          // Prefer the shortest reachable adjacent cell, keeping the body
          // itself free for other officers. Stable ordering breaks ties.
          const adjacent=[{x:contact.x-1,y:contact.y},{x:contact.x+1,y:contact.y},
            {x:contact.x,y:contact.y-1},{x:contact.x,y:contact.y+1}];
          const routes=adjacent.filter(point=>displayedFog.visible.has(point.x+','+point.y))
            .flatMap(point=>{
              const route=previewMove(point,[actor]);
              return route.ok&&route.paths[0]?.length?[{point,length:route.paths[0].length}]:[];
            }).sort((a,b)=>a.length-b.length||a.point.x-b.point.x||a.point.y-b.point.y);
          const destination=routes[0]?.point;
          return destination?[{id:contact.id,label:contact.label,cell:destination.x+','+destination.y}]:[];
        }):[];
        if(targetedBody&&lootView&&(!actor||!lootSources.length&&!lootApproaches.length)){
          // No item preview until the canonical proximity/sight check passes.
          // Group selection does not silently assign a looter.
          return <section className="ground-station-context" role="region" aria-label="Registrar contacto abatido" data-testid="ground-body-context">
            <header><span><small>REGISTRO DE CAMPO</small><strong>{targetedBody.label}</strong></span>
              <button type="button" aria-label="Cerrar registro" onClick={()=>setLootTarget(null)}>×</button></header>
            <p>{!actor?'Selecciona un oficial para registrar el contacto.':'No se puede registrar desde esta posición. Elige otro oficial o acércate.'}</p>
            {squad.filter(o=>lootView.officers.some(live=>live.id===o.id&&live.hp>0)).map(o=>
              <button type="button" key={o.id} data-testid={'ground-body-select-'+o.id}
                onClick={()=>{setSelected([o.id]);setPlanned(null);setHover(null);setMoveMode(false);setQueueFor(null);}}>{o.name}</button>)}
          </section>;
        }
        const lootPanel=actor&&lootView&&lootView.officers.some(o=>o.id===actor&&o.hp>0)
          ? <GroundLootPanel key={actor+(combat?'-combat':'-explore')} officer={actor} officerName={officerName(actor)}
              sources={lootSources} approaches={lootApproaches} inCombat={!!combat}
              requestedSource={targetedBody?.id??null} onCloseRequest={()=>setLootTarget(null)}
              onApproach={cell=>{
                setPlanned(null);setHover(null);
                const target=targetedBody?.id;
                if(requestMove(cell)&&target)setLootTarget(target);
              }}
              recovered={lootView.recovered(actor)}
              onTakeAll={!combat&&salvage?(hostile,items)=>salvage.takeAll(actor,hostile,items):undefined}
              disabled={disabled||(!!combat&&!combat.officers.some(o=>o.id===actor&&o.ap>0))}
              onTake={(hostile,item)=>combat?combat.command({type:'loot',officer:actor,hostile,item})
                :salvage?.take(actor,hostile,item)??false}/>:null;
        if(!combat){
          if(!actor||!lootView||!lootPanel||
            (!lootSources.length&&!lootApproaches.length&&!lootView.recovered(actor).length))return null;
          return <div className="ground-combat-hud ground-resolved-loot-hud" data-testid="ground-resolved-loot-hud"
            role="region" aria-label="Equipo recuperable">{lootPanel}</div>;
        }
        const title=combat.phase==='squad'?'COMBATE · RONDA '+combat.round
          :combat.phase==='victory'?'CONTACTOS NEUTRALIZADOS'
          :combat.phase==='truce'?'ALTO EL FUEGO':'EQUIPO ABATIDO';
        return <div className="ground-combat-hud" data-testid="ground-combat-hud"
          data-phase={combat.phase} data-round={combat.round} role="region" aria-label="Combate por turnos">
          <strong className="ground-combat-title">{title}</strong>
          <p className="ground-combat-log" data-testid="ground-combat-log" role="status" aria-live="polite">
            {combat.log.slice(-2).map((line,i)=><span key={i}>{line}</span>)}
          </p>
          {combat.phase==='squad'&&combat.carbine&&<p className="ground-combat-gear" data-testid="ground-combat-carbine">
            Carabina de pulsos: {officerName(combat.carbine)} · disparo pesado</p>}
          {combat.phase==='squad'&&<div className="ground-combat-actions">
            <button type="button" data-testid="ground-combat-parley" disabled={disabled||!parley.ok}
              title={parley.ok?'Negociar un alto el fuego':SHOT_REASONS[parley.reason??'']??'Elige un oficial'}
              onClick={()=>{if(actor)combat.command({type:'parley',officer:actor});}}>{parley.radio?'Tregua por radio':'Alto el fuego'}</button>
            <button type="button" data-testid="ground-combat-treat" disabled={disabled||!treat}
              title={treat?'Atender a '+officerName(treat):'Solo la médica, junto a un herido'}
              onClick={()=>{if(actor&&treat)combat.command({type:'treat',officer:actor,target:treat});}}>
              {treat?'Curar a '+officerName(treat):'Curar'}</button>
            <button type="button" data-testid="ground-combat-end-turn" disabled={disabled}
              onClick={()=>{setPlanned(null);combat.command({type:'end-turn'});}}>Fin del turno</button>
          </div>}
          {lootPanel}
           {combat.phase==='defeat'&&<button type="button"
            data-testid="ground-combat-retry" disabled={disabled} onClick={combat.retry}>Reintentar desde el contacto</button>}
        </div>;
      })()}
    </div>
    {/* One canonical set of selection buttons. A desktop crew rail and a
        compact mobile row present the SAME state and IDs; never clone buttons
        (duplicated test IDs/focus targets would break keyboard and touch). */}
    <div className="ground-squad-crew-rail" data-testid="ground-crew-rail"
      role="group" aria-label="Oficiales desplegados">
      <div className="ground-squad-crew-heading" aria-hidden="true">
        <span>EQUIPO DE SUPERFICIE</span>
        <span>{selected.length}/{squad.length}</span>
      </div>
      <div className="ground-squad-crew-list">
        {squad.map((officer, index) => {
          const unit = units.find(item => item.id === officer.id);
          const rank = OFFICERS.find(item => item.id === officer.id)?.rank;
          const isActive = selected.includes(officer.id);
          const routeActive=realtime&&isActive&&realtimeMovingIds.includes(officer.id);
          const signature=routeSignature(squad.findIndex(o=>o.id===officer.id));
          // Where this officer is heading right now (real walk state only).
          const walkingNow=realtime?undefined:walks.find(walk=>walk.officerId===officer.id);
          const heading=walkingNow
            ? walkingNow.path[walkingNow.path.length-1]
            : realtime&&realtimeMovingIds.includes(officer.id)
              ? officers.find(o=>o.id===officer.id)?.route?.at(-1) : undefined;
          return <button key={officer.id} type="button"
            style={routeActive||heading?{borderLeftColor:signature.color}:undefined}
            className="ground-squad-crew-entry" data-testid={'ground-select-' + officer.id}
            aria-pressed={isActive} disabled={disabled}
            onClick={() => setSelected(previous => selectOfficer(
              squad.map(item => ({ id: item.id, x: 0, y: 0, visible: true })),
              previous, officer.id, additiveRoster))}>
            <span className="ground-squad-crew-portrait" aria-hidden="true">
              <GroundCrewPortrait officerId={officer.id}/>
              {index<9&&<kbd className="ground-squad-crew-hotkey"
                data-testid={'ground-hotkey-'+officer.id}>{index+1}</kbd>}
            </span>
            <span className="ground-squad-crew-copy">
              <strong>{officer.name}</strong>
              {heading
                ? <small data-testid={'ground-crew-heading-'+officer.id}
                    data-destination={cellLabel(heading.x)+','+cellLabel(heading.y)}>
                    <span className="ground-squad-crew-enroute"
                      style={{color:signature.color}}>En marcha → {cellLabel(heading.x)}:{cellLabel(heading.y)}</span>
                  </small>
                : combat ? (()=>{
                    const status=combat.officers.find(item=>item.id===officer.id);
                    return <small data-testid={'ground-combat-officer-'+officer.id}
                      data-hp={status?.hp} data-ap={status?.ap}
                      className={status&&status.hp<=0?'ground-combat-down':undefined}>
                      {status&&status.hp<=0?'Abatido':'PV '+status?.hp+'/'+combat.maxHp+' · Órdenes '+status?.ap}
                    </small>;
                  })()
                : <small>{rank ?? 'Oficial'}{unit ? ' · ' + (realtime ?
                    unit.gridX.toFixed(1)+':'+unit.gridY.toFixed(1) :
                    unit.gridX+':'+unit.gridY) : ''}</small>}
            </span>
            <span className="ground-squad-crew-indicator" aria-hidden="true">
              {isActive ? '◆' : '◇'}
            </span>
          </button>;
        })}
      </div>
    </div>
    <div className="ground-squad-toolbar" aria-label="Órdenes del equipo">
      <button type="button" data-testid="ground-select-all" disabled={disabled}
        aria-label="Todo el equipo" aria-keyshortcuts="A" title="Seleccionar los tres oficiales (A)"
        onClick={() => setSelected(squad.map(officer => officer.id))}>Todos<kbd
          className="ground-squad-toolbar-hotkey" data-testid="ground-hotkey-all"
          aria-hidden="true">A</kbd></button>
      <button type="button" data-testid="ground-selection-additive" disabled={disabled}
        aria-label="Añadir selección" title="Activar selección múltiple"
        aria-pressed={additiveRoster} onClick={() => setAdditiveRoster(value => !value)}>
        {additiveRoster ? 'Sumar ✓' : 'Sumar'}
      </button>
      <button type="button" data-testid="ground-move-mode" aria-pressed={moveMode} disabled={disabled}
        aria-label={moveMode ? 'Cancelar movimiento' : 'Mover selección · tocar destino'}
        title="Ordenar movimiento tocando la casilla de destino"
        onClick={() => {
          setQueueFor(null);
          setMoveMode(value => !value);
          setKeyboardCell(leaderUnit ? {x:Math.round(leaderUnit.gridX),y:Math.round(leaderUnit.gridY)} : {x:position.x,y:position.y});
        }}>
        {moveMode ? 'Cancelar' : 'Mover'}
      </button>
      {realtime && onRealtimeStop && !perimeterAtHand && <button type="button" data-testid="ground-stop-officer"
        disabled={disabled || !selected.some(id=>realtimeMovingIds.includes(id))}
        aria-label={selected.length===1?'Detener oficial seleccionado':'Detener oficiales seleccionados'}
        title="Cancelar las rutas seleccionadas sin cambiar de posición"
        onClick={()=>{
          if(!onRealtimeStop([...selected]))return;
          setQueueFor(null);
          setMoveMode(false);
          setOrderedIds([]);
          setLastNotice('move');
          setMoveNotice(selectedUnit?selectedUnit.name+' se ha detenido.':'Formación de '+selected.length+' oficiales detenida.');
        }}>Detener</button>}
      {/* Only while a patrol is in sight: the team can let it walk on. */}
      {onWait && !realtime && patrolHints.length>0 && <button type="button" data-testid="ground-wait"
        disabled={disabled} aria-label="Esperar un turno sin moverse"
        title="El equipo se queda quieto mientras las patrullas dan un paso"
        onClick={()=>{
          if(!onWait())return;
          setQueueFor(null);
          setMoveMode(false);
          setLastNotice('move');
          setMoveNotice('El equipo espera en posición.');
        }}>Esperar</button>}
      {/* While patrols walk the map: the team's posture, cycled walk → crouched
          → run. Free to change; it times and voices every later order. */}
      {onStance && stance && !realtime && Object.hasOwn(STANCE_TEXT,stance) && <button type="button"
        data-testid="ground-stance" data-stance={stance} disabled={disabled}
        aria-label={'Postura: '+STANCE_TEXT[stance].name+' · cambiar a '+STANCE_TEXT[NEXT_STANCE[stance]].name}
        title={stanceRule(stance)}
        onClick={()=>{
          const next=NEXT_STANCE[stance];
          if(!onStance(next))return;
          setQueueFor(null);
          setLastNotice('move');
          setMoveNotice('El equipo avanza '+STANCE_TEXT[next].name+': '+stanceRule(next)+'.');
        }}>{STANCE_TEXT[stance].label}</button>}
      <button type="button" data-testid="ground-inspect-probe"
        disabled={disabled || !probeAtHand}
        aria-label={'Investigar sonda ' + (probeAtHand ? 'con ' + selectedUnit?.name : '· requiere proximidad')}
        title={probeAtHand ? 'Investigar con el oficial seleccionado' : 'Requiere un oficial adyacente a la sonda'}
        onClick={() => { runStationOrder('inspect-probe'); }}>
        Sonda
      </button>
      <button type="button" data-testid="ground-assist-civilians"
        disabled={disabled || !reliefAtHand}
        aria-label={'Atender civiles ' + (reliefAtHand ? 'con ' + selectedUnit?.name : '· requiere proximidad')}
        title={reliefAtHand ? 'Atender civiles con el oficial seleccionado' : 'Requiere un oficial adyacente al puesto de socorro'}
        onClick={() => { runStationOrder('assist-civilians'); }}>
        Civiles
      </button>
      {/* A sixth command only materializes when a *single* selected officer
          is physically adjacent to the real uplink. It is not an always-on
          fake button or a second copy of the classic camera controls. */}
      {perimeterAtHand && selectedUnit && <button type="button"
        data-testid="ground-perimeter-contact" disabled={disabled}
        aria-label={'Establecer contacto en la baliza con ' + selectedUnit.name}
        title="Abrir canal: los contactos responden y el encuentro empieza aquí"
        onClick={() => { runStationOrder('perimeter-contact'); }}>Baliza</button>}
    </div>
    <div className="ground-squad-event-strip" aria-label="Estado del equipo y órdenes">
    <p className="ground-squad-status" data-testid="ground-selection-status" role="status">
      {selected.length === 0 ? 'Ningún oficial seleccionado' :
        selected.length === squad.length ? 'Todo el equipo seleccionado' :
        selected.length + ' de ' + squad.length + ' oficiales seleccionados'}
    </p>
    <p className="ground-squad-notice-current" data-testid="ground-current-notice" aria-live="polite">
      {lastNotice === 'science' ? scienceNotice : lastNotice === 'medical' ? medicalNotice : lastNotice === 'perimeter' ? perimeterNotice : touchMoveNotice}
    </p>
    {/* Keep existing semantic status IDs for live feedback and regression
        contracts, visually condensed into the single latest notice above. */}
    <p className="ground-squad-status ground-squad-announcement" data-testid="ground-move-status" role="status">{touchMoveNotice}</p>
    <p className="ground-squad-status ground-squad-announcement" data-testid="ground-probe-status" role="status" aria-live="polite">{scienceNotice}</p>
    <p className="ground-squad-status ground-squad-announcement" data-testid="ground-medical-status" role="status" aria-live="polite">{medicalNotice}</p>
    <p className="ground-squad-status ground-squad-announcement" data-testid="ground-perimeter-status" role="status" aria-live="polite">{perimeterNotice}</p>
    </div>
    <details className="ground-squad-instructions">
      <summary>Controles y ayuda</summary>
      {onRealtimeToggle && <button type="button" className="ground-realtime-toggle"
        data-testid="ground-realtime-toggle" aria-pressed={realtime}
        disabled={disabled} onClick={event=>{
          setQueueFor(null);
          setMoveMode(false);
          onRealtimeToggle();
          // Disclosure must not cover/intercept ground picking after activation.
          event.currentTarget.closest('details')?.removeAttribute('open');
        }}>
        {realtime?'Volver al movimiento clásico':'Probar movimiento libre del equipo (beta)'}
      </button>}
      {realtime&&<button type="button" className="ground-realtime-toggle"
        data-testid="ground-queue-next" disabled={disabled||selected.length<1||selected.length>3}
        aria-pressed={queueFor!==null}
        onClick={event=>{
          if(queueFor!==null){
            // This only leaves the one-shot queueing mode. Existing routes
            // stay authoritative, so a mistaken tap can never cancel a team
            // that is already travelling.
            setQueueFor(null);
            setMoveMode(false);
            setLastNotice('move');
            setMoveNotice('Añadir destino cancelado; las rutas actuales se conservan.');
            event.currentTarget.closest('details')?.removeAttribute('open');
            svg.current?.focus({preventScroll:true});
            return;
          }
          setQueueFor([...selected]);
          setMoveMode(true);
          setLastNotice('move');
          setKeyboardCell(leaderUnit
            ?{x:Math.round(leaderUnit.gridX),y:Math.round(leaderUnit.gridY)}
            :{x:position.x,y:position.y});
          event.currentTarget.closest('details')?.removeAttribute('open');
          svg.current?.focus({preventScroll:true});
        }}>{queueFor!==null?'Cancelar destino en cola':selected.length===1?'Añadir destino al oficial':'Añadir destino a la formación'}</button>}
      <p className="ground-squad-help">{realtime
        ? 'Beta: toca o haz clic en terreno libre para ordenar al oficial o equipo seleccionado. «Añadir destino» prepara una única orden encadenada para la selección. Shift + clic derecho o Shift + Enter en modo Mover añade un destino si las rutas son compatibles. Los compañeros reservan sus rutas. Volver al clásico descarta el recorrido de prueba.'
        : 'El modo clásico conserva el movimiento por casillas. La beta opcional permite que hasta tres oficiales avancen simultáneamente, sin alterar este historial.'}</p>
      <p className="ground-squad-help">Clic en un oficial, Shift+clic o arrastrar para seleccionar.
      Las teclas 1, 2 y 3 eligen a cada oficial; con Mayús lo suman o lo quitan.
      En móvil, activa «Sumar» y toca los nombres para crear un grupo.
      Con la selección hecha, la casilla decide la orden: suelo libre, mover;
      una estación (o su placa), usarla, acercándose primero si hace falta.
      Fuera de combate, toca un contacto abatido para registrar su equipo;
      el clic derecho o Mover siguen permitiendo pisar su casilla.
      El clic derecho también mueve. Con teclado, «Mover», flechas y Enter.
      Sin «Mover» armado, las flechas desplazan la cámara por el terreno ya
      descubierto; C o Inicio la recentra en el equipo.
      La niebla negra indica terreno desconocido; el terreno gris oscuro es un recuerdo
      y solo las casillas iluminadas están a la vista del equipo.
      La sonda científica y el puesto de socorro admiten acciones del oficial adyacente,
      usando su habilidad real. El archivo de sensores y la baliza también
      admiten interacción contextual. El transportador solicita el regreso de todo el equipo,
      con confirmación antes de partir.</p>
    </details>
  </div>;
}
