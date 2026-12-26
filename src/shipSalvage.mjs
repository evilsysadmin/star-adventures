// Ship cargo receipts for the canonical K-47 landing. The caller must
// invoke extraction only on a successful return to the ship. Receipts
// retain the actual validated encounter, not arbitrary item/owner fields.
// Local replay integrity, not a server-side authority.
import { replayResolvedSalvage } from './groundResolvedSalvage.mjs';
import { groundSalvageCatalog, groundCacheCatalog } from './groundSalvage.mjs';
import { replayGroundCache, groundCaches } from './groundCache.mjs';

export const SHIP_SALVAGE_VERSION=1;
const fail=message=>{throw new RangeError(message);};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).sort().join('|')===keys.slice().sort().join('|');
const copy=value=>JSON.parse(JSON.stringify(value));
const maxItems=world=>world.scenes.surface.hostiles.reduce((n,h)=>n+groundSalvageCatalog(h.id).length,0)+
  groundCaches(world).reduce((n,c)=>n+groundCacheCatalog(c.id).length,0);
export const startShipSalvage=()=>({version:SHIP_SALVAGE_VERSION,receipts:[]});

// A receipt is either a resolved encounter or a landing's cache journal.
const isCacheJournal=record=>exact(record,['version','entries']);
function extractedItems(world,record){
  if(isCacheJournal(record))
    return replayGroundCache(world,record).taken.map(({recoveredBy,source,...item})=>
      ({...item,recoveredBy,source,location:'ship'}));
  const state=replayResolvedSalvage(world,record);
  return state.log.filter(event=>event.type==='loot')
    .map(event=>{
      const item=groundSalvageCatalog(event.hostile).find(entry=>entry.instanceId===event.item);
      if(!item)fail('Invalid recovered item');
      return {...item,recoveredBy:event.officer,source:event.hostile,location:'ship'};
    });
}
/** Derive cargo and provenance from successful extraction receipts.
 * Instance IDs are unique for the authored mission, not per landing.
 * Each receipt must contribute at least one previously unbanked item.
 */
export function replayShipSalvage(world,save){
  if(!exact(save,['version','receipts'])||save.version!==SHIP_SALVAGE_VERSION||
    !Array.isArray(save.receipts)||save.receipts.length>maxItems(world))fail('Invalid ship salvage save');
  const cargo=new Map();
  for(const record of save.receipts){
    let added=0;
    for(const entry of extractedItems(world,record)){
      if(cargo.has(entry.instanceId))continue;
      cargo.set(entry.instanceId,Object.freeze(entry));added++;
    }
    if(!added)fail('Redundant ship salvage receipt');
  }
  return Object.freeze([...cargo.values()]);
}
/** Prepare one atomic, idempotent transfer of all recovered items from a
 * resolved encounter. No changes to the encounter or existing ship save.
 * Write the resulting receipt before clearing the ground checkpoint.
 */
export function bankGroundSalvage(world,save,record){
  const existing=replayShipSalvage(world,save);
  const known=new Set(existing.map(item=>item.instanceId));
  const recovered=extractedItems(world,record);
  const newItems=recovered.filter(item=>!known.has(item.instanceId));
  if(!newItems.length)return {save,added:Object.freeze([])};
  const next={version:SHIP_SALVAGE_VERSION,receipts:[...save.receipts,copy(record)]};
  replayShipSalvage(world,next);
  return {save:next,added:Object.freeze(newItems.map(Object.freeze))};
}
export function serializeShipSalvage(world,save){
  replayShipSalvage(world,save);
  const raw=JSON.stringify(save);
  if(raw.length>4_000_000)fail('Ship salvage checkpoint too large');
  return raw;
}
export function deserializeShipSalvage(world,raw){
  if(typeof raw!=='string'||raw.length>4_000_000)fail('Invalid ship salvage checkpoint');
  const save=JSON.parse(raw);
  replayShipSalvage(world,save);
  return save;
}
