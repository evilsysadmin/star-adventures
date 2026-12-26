import { useEffect, useState } from 'react';
import { pushEscapeLayer } from '../escapeLayer';
import type { GroundLootItem } from './GroundLootPanel';

export type GroundTruceTermsView = {
  negotiator:string;
  hostile:{id:string;label:string};
  items:readonly GroundLootItem[];
  demand:(instanceId:string)=>boolean;
};
// The captain asks for a purpose, not a catalogue entry: the device still
// arrives unidentified and only the ship's laboratory can make it usable.
const DEMANDS:Record<string,string>={
  'encrypted-comms':'Su canal cifrado',
  'access-datapad':'Sus credenciales de acceso',
  'sensor-jammer':'Su inhibidor de sensores',
};
export const truceDemandLabel=(id:string)=>DEMANDS[id]??'Un dispositivo';

export function GroundTruceTerms({terms,negotiatorName,disabled,onClose,onSettled}:{
  terms:GroundTruceTermsView;negotiatorName:string;disabled:boolean;
  onClose:()=>void;onSettled:(message:string)=>void;
}){
  const [failed,setFailed]=useState(false);
  useEffect(()=>pushEscapeLayer(()=>{onClose();return true;}),[]);
  return <section className="ground-station-context ground-truce-terms" role="region"
    aria-label="Condiciones de la tregua" data-testid="ground-truce-terms">
    <header><span><small>CONDICIONES DE LA TREGUA</small><strong>{terms.hostile.label}</strong></span>
      <button type="button" aria-label="Cerrar condiciones" data-testid="ground-truce-close" onClick={onClose}>×</button></header>
    <p>{negotiatorName} puede exigir un dispositivo como precio del alto el fuego. Llegará sin activar: el laboratorio de a bordo tendrá que identificarlo.</p>
    {terms.items.map(item=><button type="button" key={item.instanceId} disabled={disabled}
      data-testid={'ground-truce-demand-'+item.id} onClick={()=>{
        if(terms.demand(item.instanceId))
          onSettled(terms.hostile.label+' entrega '+truceDemandLabel(item.id).toLowerCase()+' a '+negotiatorName+'.');
        else setFailed(true);
      }}>Exigir: {truceDemandLabel(item.id).toLowerCase()}</button>)}
    <small role="status">{failed?'No se ha podido registrar la entrega.':'Solo una exigencia. Puedes cerrarlo y decidir antes de regresar a la nave.'}</small>
  </section>;
}
