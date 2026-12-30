// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useId,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,Search} from './ToteIcons';
export type Option={value:string;label:string;/** Shown at the right, such as its sales. */note?:string;color?:string};
/** Pick one or more from a list, with a search. Nothing picked means all. */
export default function Pick({label,all,options,picked,onPick,className=''}:{label:string;/** What it says when nothing is picked. */all:string;options:Option[];picked:string[];onPick:(values:string[])=>void;className?:string}){
 const [place,setPlace]=useState<CSSProperties|null>(null),[term,setTerm]=useState(''),button=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),id=useId();
 const close=()=>{setPlace(null);setTerm('')},names=picked.map(value=>options.find(option=>option.value===value)?.label||value),said=!names.length?all:names.length<3?names.join(', '):`${names.length} picked`;
 // The panel stays inside the window, below the button or above it
 const put=()=>{const box=button.current!.getBoundingClientRect(),width=Math.min(320,innerWidth-16),below=innerHeight-box.bottom-12,above=box.top-12,under=below>=260||below>=above;setPlace({width,left:Math.max(8,Math.min(box.left,innerWidth-width-8)),maxHeight:Math.min(420,under?below:above),...(under?{top:box.bottom+4}:{bottom:innerHeight-box.top+4})})},open=()=>place?close():put()
 useEffect(()=>{if(!place)return;
  const press=(event:PointerEvent)=>{const to=event.target as Node;if(!panel.current?.contains(to)&&!button.current?.contains(to))close()},key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();close();button.current?.focus()}},moved=(event:Event)=>{if(!panel.current?.contains(event.target as Node))put()};
  document.addEventListener('pointerdown',press);document.addEventListener('keydown',key,true);addEventListener('resize',put);document.addEventListener('scroll',moved,true);
  return()=>{document.removeEventListener('pointerdown',press);document.removeEventListener('keydown',key,true);removeEventListener('resize',put);document.removeEventListener('scroll',moved,true)}},[!!place]);
 const word=term.trim().toLowerCase(),shown=options.filter(option=>!word||option.label.toLowerCase().includes(word)||option.value.toLowerCase().includes(word));
 return <span className={'tp '+className}><button ref={button} type="button" className={'tp-button'+(picked.length?' tp-on':'')} aria-haspopup="dialog" aria-expanded={!!place} aria-controls={id} aria-label={`${label}: ${said}`} title={names.join(', ')||all} onClick={open}><span>{label}</span><b>{said}</b><ChevronDown size={14}/></button>
  {place&&createPortal(<div ref={panel} id={id} className="tp-panel" role="dialog" aria-label={label} style={place}><label className="tp-search"><Search size={14}/><input type="search" autoFocus aria-label={`Search ${label.toLowerCase()}`} placeholder="Search" value={term} onChange={event=>setTerm(event.target.value)}/></label>
   <div className="tp-list">{shown.map(option=><label key={option.value}><input type="checkbox" checked={picked.includes(option.value)} onChange={event=>onPick(event.target.checked?[...picked,option.value]:picked.filter(value=>value!==option.value))}/>{option.color&&<i style={{background:option.color}}/>}<span title={option.label}>{option.label||'None'}</span>{option.note&&<small>{option.note}</small>}</label>)}{!shown.length&&<p>Nothing found</p>}</div>
   <footer><button type="button" disabled={!picked.length} onClick={()=>onPick([])}>{all}</button><button type="button" onClick={()=>{close();button.current?.focus()}}>Done</button></footer></div>,document.body)}</span>
}
