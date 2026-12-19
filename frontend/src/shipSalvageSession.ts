import { writeVerifiedCheckpoint } from './verifiedCheckpoint.ts';
import { startShipSalvage, replayShipSalvage, bankGroundSalvage,
  serializeShipSalvage, deserializeShipSalvage } from '../../src/shipSalvage.mjs';
import { replayResolvedSalvage } from '../../src/groundResolvedSalvage.mjs';
import type { CombatRecord } from './groundCombatSession.ts';
import type { CacheJournal } from './groundCacheSession.ts';
import { replayGroundCache } from '../../src/groundCache.mjs';

export const SHIP_SALVAGE_KEY='shadowops.star-adventures.ship-salvage.v1';
type Store=Pick<Storage,'getItem'|'setItem'>|null;
type Result={ok:true;added:number}|{ok:false;added:0};
type ShipSave=ReturnType<typeof startShipSalvage>;
export function loadShipSalvage(world:unknown,storage:Store):ShipSave{
  if(!storage)throw new Error('Storage unavailable');
  const raw=storage.getItem(SHIP_SALVAGE_KEY);
  return raw===null?startShipSalvage():deserializeShipSalvage(world,raw);
}
export function readShipCargo(world:unknown,storage:Store){
  return replayShipSalvage(world,loadShipSalvage(world,storage));
}
/** Only call after a valid confirmed surface-to-bridge transition is
 * calculated, but BEFORE publishing it. Do not clear the encounter here.
 * An already committed receipt makes retry after interruption idempotent.
 * A corrupt cargo checkpoint is never overwritten with a fresh one.
 */
export function bankOnReturn(world:unknown,record:CombatRecord|CacheJournal|null,storage:Store):Result{
  if(!record)return {ok:true,added:0};
  const cache='entries' in record;
  if(!cache&&!record.resolved)return {ok:true,added:0};
  try{
    const carried=cache?replayGroundCache(world,record).taken.length>0
      :replayResolvedSalvage(world,record).log.some((event:{type:string})=>event.type==='loot');
    if(!carried)return {ok:true,added:0};
    const save=loadShipSalvage(world,storage);
    const result=bankGroundSalvage(world,save,record);
    if(!result.added.length)return {ok:true,added:0};
    const raw=serializeShipSalvage(world,result.save);
    if(!writeVerifiedCheckpoint(storage,SHIP_SALVAGE_KEY,()=>raw))return {ok:false,added:0};
    return {ok:true,added:result.added.length};
  }catch{return {ok:false,added:0};}
}
