import { useEffect, useState } from 'react';
import { pushEscapeLayer } from '../escapeLayer';
import './groundLootPanel.css';

export type GroundLootItem={id:string;instanceId:string;label:string;slot:string;identified:boolean};
type Source={id:string;label:string;items:readonly GroundLootItem[]};
type Approach={id:string;label:string;cell:string};
const slots:Record<string,string>={hands:'Arma / suelo',belt:'Cinturón',pocket:'Bolsillo',backpack:'Mochila',case:'Maletín'};
export const equipmentName=(item:Pick<GroundLootItem,'identified'|'label'>)=>item.identified?item.label:'Equipo sin identificar';

// Small original vector equipment pictograms. Unidentified technology
// deliberately shares one generic silhouette; never expose its actual ID.
export function EquipmentGlyph({item}:{item:Pick<GroundLootItem,'id'|'identified'>}){
  const kind=item.identified?item.id:'unknown';
  return <svg viewBox="0 0 64 48" className="ground-loot-glyph" aria-hidden="true">
    <g fill="#203d46" stroke="#90c1be" strokeWidth="1.5" strokeLinejoin="round">
      {kind==='pulse-carbine'?<>
        <path d="M5 19h15l4-6h23v5h12v7H43l-6 7h-8l-1-8H17l-9 5H5Z"/>
        <path d="M24 24l-4 12h8l6-12M28 13V9h11v4" fill="#466568"/>
        <path d="M33 18h10M47 22h12" stroke="#f1d29a"/>
      </>:kind==='energy-cell'?<>
        <rect x="17" y="10" width="30" height="31" rx="4"/>
        <path d="M25 10V6h14v4M23 17h18v16H23Z" fill="#395d5f"/>
        <path d="m34 18-7 9h6l-3 6 8-11h-6Z" fill="#f1d29a" stroke="none"/>
      </>:kind==='field-medkit'?<>
        <rect x="10" y="13" width="44" height="27" rx="5"/>
        <path d="M23 13V8h18v5M10 21h44"/>
        <path d="M28 20h8v6h6v7h-6v6h-8v-6h-6v-7h6Z" fill="#c6d9ce" stroke="none"/>
      </>:kind==='encrypted-comms'?<>
        <rect x="21" y="13" width="22" height="30" rx="4"/>
        <path d="M38 13V4M26 19h12v8H26Z" fill="#395d5f"/>
        <path d="M26 33h3m4 0h3M26 38h3m4 0h3M44 8c4 2 4 7 0 9M48 4c8 4 8 13 0 17" fill="none" stroke="#f1d29a"/>
      </>:kind==='access-datapad'?<>
        <rect x="14" y="7" width="36" height="35" rx="4"/>
        <path d="M19 12h26v20H19Z" fill="#395d5f"/>
        <circle cx="28" cy="22" r="4" fill="none" stroke="#f1d29a"/>
        <path d="M32 22h9m-3 0v4M28 37h8" fill="none" stroke="#f1d29a"/>
      </>:kind==='sensor-jammer'?<>
        <path d="M18 41h28l-4-9H22Z"/>
        <path d="M29 32h6l-1-14h-4Z" fill="#395d5f"/>
        <circle cx="32" cy="15" r="4" fill="#f1d29a" stroke="none"/>
        <path d="M23 22c-5-4-5-11 0-15M41 22c5-4 5-11 0-15M17 26C8 19 8 9 17 3M47 26c9-7 9-17 0-23" fill="none" stroke="#f1d29a"/>
      </>:<>
        <path d="m17 12 30-3 7 11-7 19-30 2-7-11Z"/>
        <path d="m17 12 8 12 29-4M25 24l-8 17" stroke="#527b83"/>
        <text x="34" y="34" textAnchor="middle" fill="#f1d29a" stroke="none" fontSize="18">?</text>
      </>}
    </g>
  </svg>;
}
export function GroundLootPanel({officer,officerName,sources,approaches,recovered,disabled,onTake,onApproach,onTakeAll,inCombat=true,requestedSource=null,onCloseRequest,status='Neutralizado'}:{
  officer:string;officerName:string;sources:readonly Source[];recovered:readonly GroundLootItem[];
  // What the source is: a fallen contact by default, or e.g. a detected cache.
  status?:string;
  approaches:readonly Approach[];
  inCombat?:boolean;
  requestedSource?:string|null;onCloseRequest?:()=>void;
  disabled:boolean;onTake:(hostile:string,item:string)=>boolean;onApproach:(cell:string)=>void;
  onTakeAll?:(hostile:string,items:readonly string[])=>boolean;
}){
  const [opened,setOpened]=useState<string|null>(null);
  const source=sources.find(item=>item.id===(requestedSource??opened));
  const [notice,setNotice]=useState('');
  const close=()=>{setOpened(null);setNotice('');onCloseRequest?.();};
  const sourceId=source?.id;
  useEffect(()=>{
    if(!sourceId)return;
    return pushEscapeLayer(()=>{close();return true;});
  },[sourceId]);
  useEffect(()=>{if(opened&&!sourceId){setOpened(null);setNotice('');}},[opened,sourceId]);
  return <>
    {!source&&(!!sources.length||!!approaches.length)&&<div className="ground-loot-choices">
      {approaches.map(item=><button type="button" key={item.id}
        data-testid={'ground-loot-approach-'+item.id} disabled={disabled}
        onClick={()=>onApproach(item.cell)}>Acercarse a {item.label}{inCombat?' · 1 PA':''}</button>)}
      {sources.map(item=><button type="button" key={item.id} data-testid={'ground-loot-open-'+item.id}
        aria-expanded={false}
        onClick={()=>{setOpened(item.id);setNotice('');}}>
        <span aria-hidden="true">◇ </span>Registrar {item.label}{item.items.length===0?' · vacío':''}
      </button>)}
    </div>}
    {source&&<section role="region" aria-label={'Equipo de '+source.label}
      className="ground-loot-panel" data-testid="ground-loot-panel" data-mode={inCombat?'combat':'exploration'}>
      <header className="ground-loot-header">
        <span><small className="ground-loot-kicker">REGISTRO DE CAMPO / K-47</small><strong>{source.label}</strong>
          <small>{status} · {officerName}</small></span>
        <button type="button" aria-label="Cerrar registro" data-testid="ground-loot-close" onClick={close}>Cerrar <kbd>Esc</kbd></button>
      </header>
      <div className="ground-loot-items-label"><span>OBJETOS LOCALIZADOS</span><strong>{source.items.length}</strong></div>
      <div className="ground-loot-items">
        {source.items.length===0&&<p className="ground-loot-empty">✓ Registro completado. No queda equipo recuperable.</p>}
        {source.items.map(item=><div key={item.instanceId} className="ground-loot-item">
          <EquipmentGlyph item={item}/>
          <span><small>{slots[item.slot]??'Equipo'}</small><strong>{equipmentName(item)}</strong></span>
          <button type="button" data-testid={'ground-loot-take-'+item.instanceId}
            disabled={disabled} onClick={()=>{
              const accepted=onTake(source.id,item.instanceId);
              setNotice(accepted?equipmentName(item)+' asegurado por '+officerName+'.':'Orden no disponible.');
            }}>Recoger{inCombat?' · 1 PA':''}</button>
        </div>)}
      </div>
      {!inCombat&&onTakeAll&&source.items.length>0&&<button type="button" className="ground-loot-take-all" data-testid="ground-loot-take-all"
        disabled={disabled} onClick={()=>{
          const accepted=onTakeAll(source.id,source.items.map(item=>item.instanceId));
          setNotice(accepted?'Equipo asegurado · '+officerName+'.':'No se ha podido guardar el equipo.');
        }}>Recoger todo <span>({source.items.length})</span></button>}
      {disabled&&<small>{inCombat?'Sin órdenes disponibles para recoger.':'Recogida no disponible.'}</small>}
      <p className="ground-loot-notice" role="status">{notice}</p>
    </section>}
    {!!recovered.length&&<details className="ground-loot-carried" data-testid="ground-loot-carried" data-officer={officer} open={source?true:undefined}>
      <summary>Equipo asegurado · {officerName} ({recovered.length})</summary>
      <ul>{recovered.map(item=><li key={item.instanceId}><EquipmentGlyph item={item}/><span>{equipmentName(item)}</span></li>)}</ul>
    </details>}
  </>;
}
