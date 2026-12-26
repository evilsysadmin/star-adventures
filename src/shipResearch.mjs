// Shipboard identification is independent of collection. An unidentified
// device may not be studied until its extraction receipt has been replayed.
// The first experiment uses canonical base crew skills; progression, station
// assignments are separate future integrations.
import { OFFICERS } from './crew.mjs';
import { GROUND_FIELD_GEAR } from './groundCombat.mjs';
import { replayShipSalvage } from './shipSalvage.mjs';
import { ARCHIVE_CREDENTIALS } from './sensorCoreRecovery.mjs';
import { FIELD_MEDKIT } from './medicalEvacuation.mjs';
import { EMERGENCY_CELL } from './shipConsumables.mjs';

const rule=(discipline,required,label,report)=>Object.freeze({discipline,required,label,report});
const ANALYSIS=Object.freeze({
  'encrypted-comms':rule('science',4,'Comunicador cifrado',
    'Emisor de ráfagas cifradas. Su memoria de transmisiones ha permitido descifrar el canal de los contactos.'),
  'access-datapad':rule('science',3,'Datapad de acceso',
    'Terminal portátil con credenciales de acceso. Siguen vigentes en el archivo de sensores de K-47.'),
  'sensor-jammer':rule('engineering',4,'Inhibidor de sensores',
    'Circuito de interferencia direccional, compatible con la energía de los equipos de superficie.'),
});
const fail=message=>{throw new RangeError(message);};
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).sort().join('|')===keys.slice().sort().join('|');
export const startShipResearch=()=>({version:1,commands:[]});
function eligibility(item,officerId){
  if(!item)return {ok:false,reason:'not-in-cargo'};
  if(item.identified)return {ok:false,reason:'already-identified'};
  const profile=Object.hasOwn(ANALYSIS,item.id)?ANALYSIS[item.id]:null;
  if(!profile)return {ok:false,reason:'unknown-technology'};
  const officer=OFFICERS.find(entry=>entry.id===officerId);
  if(!officer)return {ok:false,reason:'unknown-officer'};
  const skill=officer.skills[profile.discipline];
  return {ok:skill>=profile.required,reason:skill>=profile.required?null:'insufficient-skill',
    discipline:profile.discipline,required:profile.required,skill};
}
export function replayShipResearch(world,cargoSave,research){
  const cargo=replayShipSalvage(world,cargoSave);
  if(!exact(research,['version','commands'])||research.version!==1||
    !Array.isArray(research.commands)||research.commands.length>cargo.length)
    fail('Invalid ship research journal');
  const items=new Map(cargo.map(item=>[item.instanceId,item]));
  for(const command of research.commands){
    if(!exact(command,['officer','item']))fail('Invalid research command');
    const item=items.get(command.item);
    const check=eligibility(item,command.officer);
    if(!check.ok)fail('Research not possible: '+check.reason);
    const profile=ANALYSIS[item.id];
    items.set(item.instanceId,Object.freeze({...item,identified:true,label:profile.label,
      analysis:Object.freeze({officer:command.officer,discipline:profile.discipline,report:profile.report})}));
  }
  return Object.freeze([...items.values()]);
}
/** Identified devices with a use on the surface; they travel with any team. */
const surfaceUse=id=>Object.hasOwn(GROUND_FIELD_GEAR,id)||id===ARCHIVE_CREDENTIALS||id===FIELD_MEDKIT||id===EMERGENCY_CELL;
export function shipFieldGear(items){
  return Object.freeze([...new Set(items.filter(item=>item.identified&&
    surfaceUse(item.id)).map(item=>item.id))].sort());
}
/** Preview only exposes the necessary discipline and skill, not the
 * undiscovered report. The UI must mask unidentified catalog labels. */
export function shipResearchPreview(world,cargoSave,research,officerId,itemId){
  return eligibility(replayShipResearch(world,cargoSave,research).find(item=>item.instanceId===itemId),officerId);
}
export function identifyShipEquipment(world,cargoSave,research,officerId,itemId){
  const next={version:1,commands:[...research.commands,{officer:officerId,item:itemId}]};
  replayShipResearch(world,cargoSave,research);
  replayShipResearch(world,cargoSave,next);
  return next;
}
export function serializeShipResearch(world,cargoSave,research){
  replayShipResearch(world,cargoSave,research);
  return JSON.stringify(research);
}
export function deserializeShipResearch(world,cargoSave,raw){
  if(typeof raw!=='string'||raw.length>16384)fail('Invalid research checkpoint');
  const research=JSON.parse(raw);
  replayShipResearch(world,cargoSave,research);
  return research;
}
