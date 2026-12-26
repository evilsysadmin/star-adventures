import { writeVerifiedCheckpoint } from './verifiedCheckpoint.ts';
// Browser session for the ship's equipment lab. Cargo and identifications are
// always rebuilt by replay from src/shipSalvage.mjs and src/shipResearch.mjs;
// nothing here grants an item, a skill or a report on its own.
import { OFFICERS } from '../../src/crew.mjs';
import { replayShipSalvage } from '../../src/shipSalvage.mjs';
import { startShipResearch, replayShipResearch, shipResearchPreview, identifyShipEquipment,
  serializeShipResearch, deserializeShipResearch } from '../../src/shipResearch.mjs';
import { loadShipSalvage } from './shipSalvageSession.ts';

/** What an identified device does for the next landing, in the player's words. */
export const FIELD_GEAR_EFFECTS:Record<string,string>={
  'access-datapad':'Cualquier oficial puede procesar el archivo de sensores, sin especialista técnico.',
  'encrypted-comms':'Un negociador puede pedir el alto el fuego por radio, a cualquier distancia.',
  'pulse-carbine':'Disparo pesado (−2) para el primer oficial del equipo sin entrenamiento táctico.',
  'energy-cell':'Un solo uso: transporte de emergencia desde cualquier punto de K-47, también en combate.',
  'field-medkit':'Suma 1 a Medicina para atender a los civiles: basta con formación médica básica.',
  'sensor-jammer':'Los contactos sólo detectan al equipo si está pegado a ellos.',
};
export const SHIP_RESEARCH_KEY='shadowops.star-adventures.ship-research.v1';
type Store=Pick<Storage,'getItem'|'setItem'>|null;
export type LabItem={id:string;instanceId:string;label:string;slot:string;identified:boolean;
  recoveredBy:string;analysis?:{officer:string;discipline:string;report:string}};
export type LabAnalyst={id:string;name:string;skill:number};
export type LabEntry={item:LabItem;discipline:string|null;required:number|null;analyst:LabAnalyst|null};
export type ShipLab={status:'ready'|'research-unreadable'|'cargo-unreadable';entries:readonly LabEntry[]};

const EMPTY:ShipLab={status:'ready',entries:[]};
function loadResearch(world:unknown,cargo:unknown,storage:NonNullable<Store>){
  const raw=storage.getItem(SHIP_RESEARCH_KEY);
  return raw===null?startShipResearch():deserializeShipResearch(world,cargo,raw);
}
/** Everyone is aboard, so the most skilled qualified officer is proposed. */
function labEntry(world:unknown,cargo:unknown,research:unknown,item:LabItem):LabEntry{
  if(item.identified)return {item,discipline:null,required:null,analyst:null};
  let discipline:string|null=null,required:number|null=null,analyst:LabAnalyst|null=null;
  for(const officer of OFFICERS){
    const check=shipResearchPreview(world,cargo,research,officer.id,item.instanceId) as
      {ok:boolean;discipline?:string;required?:number;skill?:number};
    discipline??=check.discipline??null;required??=check.required??null;
    if(check.ok&&check.skill!==undefined&&(!analyst||check.skill>analyst.skill))
      analyst={id:officer.id,name:officer.name,skill:check.skill};
  }
  return {item,discipline,required,analyst};
}
/** Unreadable research never hides legitimately recovered cargo, and is
 * never overwritten: the gear stays visible but cannot be analysed. */
export function readShipLab(world:unknown,storage:Store):ShipLab{
  if(!storage)return EMPTY;
  let cargo;
  try{cargo=loadShipSalvage(world,storage);}catch{return {status:'cargo-unreadable',entries:[]};}
  try{
    const research=loadResearch(world,cargo,storage);
    return {status:'ready',entries:(replayShipResearch(world,cargo,research) as readonly LabItem[])
      .map(item=>labEntry(world,cargo,research,item))};
  }catch{
    return {status:'research-unreadable',entries:(replayShipSalvage(world,cargo) as readonly LabItem[])
      .map(item=>({item,discipline:null,required:null,analyst:null}))};
  }
}
/** The identification only counts once its journal reads back from storage. */
export function analyseShipCargo(world:unknown,storage:Store,officer:string,item:string):'identified'|'rejected'|'not-saved'{
  if(!storage)return 'not-saved';
  let raw:string;
  try{
    const cargo=loadShipSalvage(world,storage);
    raw=serializeShipResearch(world,cargo,
      identifyShipEquipment(world,cargo,loadResearch(world,cargo,storage),officer,item));
  }catch{return 'rejected';}
  return writeVerifiedCheckpoint(storage,SHIP_RESEARCH_KEY,()=>raw)?'identified':'not-saved';
}
