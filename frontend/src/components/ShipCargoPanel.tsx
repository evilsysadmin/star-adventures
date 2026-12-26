import { useState } from 'react';
import { OFFICERS } from '../../../src/crew.mjs';
import { FIELD_GEAR_EFFECTS, type ShipLab } from '../shipResearchSession';
import { EquipmentGlyph, equipmentName } from './GroundLootPanel';
import './shipCargoPanel.css';

const DISCIPLINES:Record<string,string>={science:'Ciencia',engineering:'Ingeniería'};
const officerName=(id?:string)=>OFFICERS.find(officer=>officer.id===id)?.name??'Oficial desconocido';

/** Recovered gear aboard the Meridian. Shown only when there is something to
 * show; unidentified technology reveals the specialty it needs, never itself. */
export function ShipCargoPanel({lab,onAnalyse,spent=[]}:{
  spent?:readonly string[];
  lab:ShipLab;onAnalyse:(officer:string,item:string)=>'identified'|'rejected'|'not-saved';
}){
  const [notice,setNotice]=useState('');
  if(lab.status!=='cargo-unreadable'&&!lab.entries.length)return null;
  const pending=lab.entries.filter(entry=>!entry.item.identified).length;
  return <section className="ship-cargo" data-testid="ship-cargo" aria-labelledby="ship-cargo-title" tabIndex={-1}>
    <header><h3 id="ship-cargo-title">BODEGA · EQUIPO RECUPERADO</h3>
      <span data-testid="ship-cargo-count">{pending?pending+' SIN IDENTIFICAR':'TODO IDENTIFICADO'}</span></header>
    {lab.status==='cargo-unreadable'&&<p role="alert">El registro de la bodega no se puede leer. No se ha modificado.</p>}
    {lab.status==='research-unreadable'&&<p role="alert" data-testid="ship-cargo-warning">El registro de análisis no se puede leer. El equipo sigue a salvo, pero no se puede analizar.</p>}
    <ul>{lab.entries.map(({item,discipline,required,analyst})=>
      <li key={item.instanceId} data-testid={'ship-cargo-item-'+item.instanceId} data-identified={item.identified}>
        <EquipmentGlyph item={item}/>
        <div className="ship-cargo-copy"><strong>{equipmentName(item)}</strong>
          <small>Recuperado por {officerName(item.recoveredBy)}</small>
          {item.analysis&&<p>{item.analysis.report}</p>}
          {item.identified&&spent.includes(item.instanceId)
            ?<p className="ship-cargo-effect" data-testid={'ship-cargo-spent-'+item.id}><strong>Gastada:</strong> alimentó un transporte de emergencia.</p>
            :item.identified&&FIELD_GEAR_EFFECTS[item.id]&&
            <p className="ship-cargo-effect" data-testid={'ship-cargo-effect-'+item.id}><strong>En superficie:</strong> {FIELD_GEAR_EFFECTS[item.id]}</p>}
          {item.analysis&&<small>Análisis de {officerName(item.analysis.officer)}</small>}
          {!item.identified&&discipline&&<small>Requiere {DISCIPLINES[discipline]??discipline} {required}/5</small>}
        </div>
        {!item.identified&&discipline&&(analyst
          ?<button type="button" data-testid={'ship-cargo-analyse-'+item.instanceId}
              onClick={()=>{
                const result=onAnalyse(analyst.id,item.instanceId);
                setNotice(result==='identified'?analyst.name+' ha identificado el equipo.'
                  :result==='not-saved'?'No se ha podido guardar el análisis. Reinténtalo.'
                  :'Este equipo no se puede analizar ahora.');
              }}>Analizar<small>{analyst.name} · {analyst.skill}/5</small></button>
          :<small className="ship-cargo-blocked">Nadie a bordo está capacitado</small>)}
      </li>)}</ul>
    <p role="status" className="ship-cargo-notice" data-testid="ship-cargo-notice">{notice}</p>
  </section>;
}
