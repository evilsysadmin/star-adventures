import { useState } from 'react';
import './groundLootPanel.css';

export type GroundLootItem={id:string;instanceId:string;label:string;slot:string;identified:boolean};
type Source={id:string;label:string;items:readonly GroundLootItem[]};
type Approach={id:string;label:string;cell:string};
const slots:Record<string,string>={hands:'Arma / suelo',belt:'Cinturón',pocket:'Bolsillo',backpack:'Mochila'};
const nameOf=(item:GroundLootItem)=>item.identified?item.label:'Equipo sin identificar';
export function GroundLootPanel({officer,officerName,sources,approaches,recovered,disabled,onTake,onApproach,inCombat=true}:{
  officer:string;officerName:string;sources:readonly Source[];recovered:readonly GroundLootItem[];
  approaches:readonly Approach[];
  inCombat?:boolean;
  disabled:boolean;onTake:(hostile:string,item:string)=>boolean;onApproach:(cell:string)=>void;
}){
  const [opened,setOpened]=useState<string|null>(null);
  const source=sources.find(item=>item.id===opened);
  const [notice,setNotice]=useState('');
  return <>
    {(!!sources.length||!!approaches.length)&&<div className="ground-loot-choices">
      {approaches.map(item=><button type="button" key={item.id}
        data-testid={'ground-loot-approach-'+item.id} disabled={disabled}
        onClick={()=>onApproach(item.cell)}>Acercarse a {item.label}{inCombat?' · 1 PA':''}</button>)}
      {sources.map(item=><button type="button" key={item.id} data-testid={'ground-loot-open-'+item.id}
        aria-expanded={source?.id===item.id}
        onClick={()=>{setOpened(item.id);setNotice('');}}>
        Registrar {item.label}{item.items.length===0?' · vacío':''}
      </button>)}
    </div>}
    {source&&<section role="region" aria-label={'Equipo de '+source.label}
      className="ground-loot-panel" data-testid="ground-loot-panel">
      <header><span><strong>{source.label}</strong><small>Registro · {officerName}</small></span>
        <button type="button" data-testid="ground-loot-close" onClick={()=>{setOpened(null);setNotice('');}}>Cerrar</button></header>
      <div className="ground-loot-items">
        {source.items.length===0&&<p>No queda equipo recuperable.</p>}
        {source.items.map(item=><div key={item.instanceId} className="ground-loot-item">
          <span><small>{slots[item.slot]??'Equipo'}</small><strong>{nameOf(item)}</strong></span>
          <button type="button" data-testid={'ground-loot-take-'+item.instanceId}
            disabled={disabled} onClick={()=>{
              const accepted=onTake(source.id,item.instanceId);
              setNotice(accepted?'Recuperado por '+officerName+'.':'Orden no disponible.');
            }}>Recoger{inCombat?' · 1 PA':''}</button>
        </div>)}
      </div>
      {disabled&&<small>{inCombat?'Sin órdenes disponibles para recoger.':'Recogida no disponible.'}</small>}
      <p className="ground-loot-notice" role="status">{notice}</p>
    </section>}
    {!!recovered.length&&<details className="ground-loot-carried" data-testid="ground-loot-carried" data-officer={officer}>
      <summary>Equipo recuperado · {officerName} ({recovered.length})</summary>
      <ul>{recovered.map(item=><li key={item.instanceId}>{nameOf(item)}</li>)}</ul>
    </details>}
  </>;
}
