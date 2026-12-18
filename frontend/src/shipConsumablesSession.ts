import { writeVerifiedCheckpoint } from './verifiedCheckpoint.ts';
// Spent single-use devices. An unreadable ledger is never overwritten and
// makes every energy cell unavailable: a corrupt save cannot refill one.
import { startShipConsumption, replayShipConsumption, spendEmergencyCell } from '../../src/shipConsumables.mjs';
import { loadShipSalvage } from './shipSalvageSession.ts';

export const SHIP_CONSUMED_KEY='shadowops.star-adventures.ship-consumed.v1';
type Store=Pick<Storage,'getItem'|'setItem'>|null;
type Ledger={version:1;used:string[]};

function load(world:unknown,storage:Store){
  if(!storage)throw new Error('Storage unavailable');
  const cargo=loadShipSalvage(world,storage);
  const raw=storage.getItem(SHIP_CONSUMED_KEY);
  const ledger=(raw===null?startShipConsumption():JSON.parse(raw)) as Ledger;
  replayShipConsumption(world,cargo,ledger);
  return {cargo,ledger};
}
/** Spent instance IDs, or null when they cannot be read. */
export function readSpentItems(world:unknown,storage:Store):readonly string[]|null{
  try{return load(world,storage).ledger.used;}catch{return null;}
}
/** Spend the energy cell aboard and prove the write; false changes nothing. */
export function spendEmergencyCellAboard(world:unknown,storage:Store):boolean{
  try{
    const {cargo,ledger}=load(world,storage);
    const raw=JSON.stringify(spendEmergencyCell(world,cargo,ledger));
    return writeVerifiedCheckpoint(storage,SHIP_CONSUMED_KEY,()=>raw);
  }catch{return false;}
}
