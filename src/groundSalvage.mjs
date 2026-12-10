// Authored K-47 salvage. Instance IDs are deterministic and scoped to the
// canonical encounter and source. No RNG, client-defined equipment or
// inventory mutation outside the accepted combat command journal.
const item=(id,label,slot,identified)=>Object.freeze({id,label,slot,identified});
const LOADOUTS=Object.freeze({
  aegis:Object.freeze([
    item('pulse-carbine','Carabina de pulsos','hands',true),
    item('energy-cell','Célula energética','belt',true),
    item('field-medkit','Botiquín de campaña','pocket',true),
  ]),
  veil:Object.freeze([
    item('encrypted-comms','Comunicador cifrado','belt',false),
    item('access-datapad','Datapad de acceso','pocket',false),
    item('sensor-jammer','Inhibidor de sensores','backpack',false),
  ]),
});
export function groundSalvageCatalog(hostileId){
  if(!Object.hasOwn(LOADOUTS,hostileId))return Object.freeze([]);
  return Object.freeze(LOADOUTS[hostileId].map(entry=>Object.freeze({
    ...entry,instanceId:'k47:'+hostileId+':'+entry.id,
  })));
}
