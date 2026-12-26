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
// What a contact will give up as the price of a ceasefire: one device of
// the negotiator's choice. Aegis keeps its weapons and supplies.
const TRUCE_TERMS=Object.freeze({veil:1});
export function groundTruceTerms(hostileId){
  return Object.hasOwn(TRUCE_TERMS,hostileId)?groundSalvageCatalog(hostileId):Object.freeze([]);
}
export const groundTruceTermsLimit=hostileId=>Object.hasOwn(TRUCE_TERMS,hostileId)?TRUCE_TERMS[hostileId]:0;
// Hidden caches on the surface hold their own devices, distinct from the
// ones carried by a contact: finding one never duplicates a body's loot.
const CACHES=Object.freeze({
  'veil-cache':Object.freeze([
    item('sensor-jammer','Inhibidor de sensores','case',false),
    item('access-datapad','Datapad de acceso','case',false),
  ]),
});
export function groundCacheCatalog(cacheId){
  if(!Object.hasOwn(CACHES,cacheId))return Object.freeze([]);
  return Object.freeze(CACHES[cacheId].map(entry=>Object.freeze({
    ...entry,instanceId:'k47:'+cacheId+':'+entry.id,
  })));
}
