// Resolved encounter salvage: reuse the combat journal and the validated
// exploration route snapshot, never a caller-provided officer coordinate.
// Local replay integrity only; this is not server-side anti-cheat.
import { replayGroundCombat, groundWorldAfterCombat, groundLineOfSight, groundRecoveredEquipment } from './groundCombat.mjs';
import { groundSalvageCatalog } from './groundSalvage.mjs';
import { replayGroundSquadPositions } from './groundSquadPositions.mjs';
import { startAwayTeam } from './awayTeam.mjs';

const fail=message=>{throw new RangeError(message);};
const empty=reason=>({ok:false,reason,items:[]});
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).sort().join('|')===keys.slice().sort().join('|');
function resolvedEncounter(world,record){
  if(record?.version!==1||!['victory','truce'].includes(record.resolved))
    fail('Salvage requires a resolved encounter');
  const state=replayGroundCombat(world,record.start,record.journal,record.gear);
  if(state.phase!==record.resolved)fail('Invalid resolved encounter');
  return {state,live:groundWorldAfterCombat(world,state)};
}
function available(world,state,live,snapshot,officerId,hostileId){
  const officer=state.officers.find(unit=>unit.id===officerId);
  const hostile=state.hostiles.find(unit=>unit.id===hostileId);
  if(!officer||officer.hp<=0)return empty('officer-down');
  if(!hostile||hostile.hp!==0)return empty('not-fallen');
  // First slice uses the same three-officer roster. A later ship inventory
  // can explicitly transfer ownership when the deployed roster changes.
  const ids=state.officers.map(unit=>unit.id);
  const away={...startAwayTeam(),squad:ids};
  const replay=replayGroundSquadPositions(live,away,snapshot);
  const position=replay.officers.find(unit=>unit.id===officerId);
  if(!position)return empty('not-deployed');
  if(Math.abs(position.x-hostile.x)+Math.abs(position.y-hostile.y)>1)return empty('too-far');
  if(!groundLineOfSight(world,position,hostile))return empty('no-line-of-sight');
  const taken=new Set(state.log.filter(event=>event.type==='loot').map(event=>event.item));
  return {ok:true,items:groundSalvageCatalog(hostileId).filter(item=>!taken.has(item.instanceId))};
}
function apply(world,state,live,entry){
  if(!exact(entry,['officer','hostile','item','snapshot']))fail('Invalid salvage entry');
  const preview=available(world,state,live,entry.snapshot,entry.officer,entry.hostile);
  if(!preview.ok)fail('Salvage not possible: '+preview.reason);
  if(!preview.items.some(item=>item.instanceId===entry.item))fail('Salvage item unavailable');
  return Object.freeze({...state,log:Object.freeze([...state.log,Object.freeze({
    type:'loot',round:state.round,officer:entry.officer,hostile:entry.hostile,item:entry.item,
  })])});
}
/** Rebuild both phases of ownership from the one encounter record. */
export function replayResolvedSalvage(world,record){
  const {state:initial,live}=resolvedEncounter(world,record);
  const journal=Object.hasOwn(record,'salvage')?record.salvage:[];
  const limit=initial.hostiles.reduce((n,unit)=>n+groundSalvageCatalog(unit.id).length,0);
  if(!Array.isArray(journal)||journal.length>limit)fail('Invalid salvage journal');
  let state=initial;
  for(const entry of journal)state=apply(world,state,live,entry);
  return state;
}
export function resolvedLootPreview(world,record,snapshot,officerId,hostileId){
  const state=replayResolvedSalvage(world,record);
  return available(world,state,groundWorldAfterCombat(world,state),snapshot,officerId,hostileId);
}
export function resolvedRecoveredEquipment(world,record,officerId){
  return groundRecoveredEquipment(replayResolvedSalvage(world,record),officerId);
}
/** Append a validated pickup, without AP cost or mutation of the caller.
 * The UI must supply its CURRENT canonical classic exploration snapshot;
 * realtime positions need a separate verified history before integration.
 */
export function appendResolvedSalvage(world,record,snapshot,officerId,hostileId,instanceId){
  const state=replayResolvedSalvage(world,record);
  const raw=JSON.stringify(snapshot);
  if(typeof raw!=='string'||raw.length>100_000)fail('Invalid salvage snapshot');
  const entry={officer:officerId,hostile:hostileId,item:instanceId,snapshot:JSON.parse(raw)};
  apply(world,state,groundWorldAfterCombat(world,state),entry);
  const next={...record,salvage:[...(record.salvage??[]),entry]};
  replayResolvedSalvage(world,next);
  return next;
}
