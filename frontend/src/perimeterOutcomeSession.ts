// The perimeter result of this rescue: the resolved landing encounter that
// settled it, kept after the team leaves the surface (the encounter's own
// slot is cleared on return). Replayed on every read; never trusted.
import { perimeterEncounterOutcome } from '../../src/perimeterOutcome.mjs';
import type { CombatRecord } from './groundCombatSession';

export const PERIMETER_OUTCOME_KEY='shadowops.star-adventures.perimeter-encounter.v1';
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>|null;
export type PerimeterOutcome='truce'|'victory';

export function readPerimeterOutcome(world:unknown,storage:Store):PerimeterOutcome|null{
  try{
    const raw=storage?.getItem(PERIMETER_OUTCOME_KEY);
    return raw?perimeterEncounterOutcome(world,JSON.parse(raw)) as PerimeterOutcome:null;
  }catch{return null;}
}
/** Record the first resolved encounter of this rescue; later ones change nothing. */
export function settlePerimeter(world:unknown,record:CombatRecord,storage:Store):PerimeterOutcome|null{
  const known=readPerimeterOutcome(world,storage);
  if(known)return known;
  const {version,start,journal,resolved,gear,beat,alerts}=record;
  const proof={version,start,journal,resolved,...(gear?{gear}:{}),...(beat?{beat}:{}),
    ...(alerts?.length?{alerts}:{})};
  try{
    const outcome=perimeterEncounterOutcome(world,proof) as PerimeterOutcome;
    const raw=JSON.stringify(proof);
    storage?.setItem(PERIMETER_OUTCOME_KEY,raw);
    return storage?.getItem(PERIMETER_OUTCOME_KEY)===raw?outcome:null;
  }catch{return null;}
}
export function clearPerimeterOutcome(storage:Store):void{
  try{storage?.removeItem(PERIMETER_OUTCOME_KEY);}catch{/* a stale proof is replaced by the next one */}
}
