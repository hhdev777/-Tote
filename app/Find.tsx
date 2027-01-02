// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {usePlace} from './Pick';
import {Text} from './parts';
import {Search} from './ToteIcons';
import {api} from './api';
/** A code with its name. */
export type Named={code:string;name:string};
const same=(one:string,two:string)=>one.trim().toLowerCase()===two.trim().toLowerCase();
/** A customer or a supplier by its code or its name. The glass shows them all; leaving the field takes the one that is meant, when the code or the whole name is right. */
export default function Find({label,value,onChange,onPick,options,width=180,required}:{label:string;value:string;onChange:(code:string)=>void;/** Once one is meant for certain. */onPick?:(code:string)=>void;/** Who to choose from. Without it, everyone this person may see. */options?:Named[];width?:number;required?:boolean}){
 const field=useRef<HTMLSpanElement>(null),panel=useRef<HTMLDivElement>(null),{place,open,close}=usePlace(field,panel),[all,setAll]=useState<Named[]>([]),[term,setTerm]=useState(''),[left,setLeft]=useState(false),id=useId(),list=options||all,taken=useRef(value);
 useEffect(()=>{if(!options)api('parties.list').then(got=>setAll(got.parties)).catch(()=>{})},[!options]);
 const meant=(text:string)=>{const codes=list.filter(one=>same(one.code,text)),names=codes.length?codes:list.filter(one=>same(one.name,text));return text.trim()&&names.length===1?names[0]:undefined},now=meant(value);
 const take=(code:string)=>{setLeft(false);if(code!==value)onChange(code);if(code!==taken.current){taken.current=code;onPick?.(code)}},settle=()=>{const one=meant(value);setLeft(true);if(one)take(one.code);else taken.current=value};
 const choose=(code:string)=>{close();field.current!.querySelector('input')!.focus();take(code)};
 const word=term.trim().toLowerCase(),shown=list.filter(one=>!word||one.code.toLowerCase().includes(word)||one.name.toLowerCase().includes(word)),most=200;
 return <span ref={field} className="fd" onBlur={event=>{if((event.target as Element).tagName==='INPUT'&&field.current!.contains(event.target))settle()}} onKeyDown={event=>{const one=event.key==='Enter'&&field.current!.contains(event.target as Node)&&(event.target as Element).tagName==='INPUT'&&meant(value);if(one&&one.code!==value){event.preventDefault();take(one.code)}}}>
  <Text label={label} width={width} limit={120} required={required} help={now?.name||(value.trim()&&left&&list.length?'Nobody has this code or name':'Code or name')} value={value} onChange={text=>{setLeft(false);onChange(text)}} after={<button type="button" aria-label={`Search ${label}`} title={`Search ${label}`} aria-haspopup="dialog" aria-expanded={!!place} aria-controls={id} onClick={event=>{event.preventDefault();setTerm('');open()}}><Search size={13}/></button>}/>
  {place&&createPortal(<div ref={panel} id={id} className="tp-panel fd-panel" role="dialog" aria-label={`Search ${label}`} style={place}><label className="tp-search"><Search size={14}/><input type="search" autoFocus aria-label={`Search in ${label}`} placeholder="Code or name" value={term} onChange={event=>setTerm(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&shown.length===1){event.preventDefault();choose(shown[0].code)}}}/></label>
   <div className="tp-list">{shown.slice(0,most).map(one=><button type="button" key={one.code} aria-current={one.code===value||undefined} onClick={()=>choose(one.code)}><b>{one.code}</b><span>{one.name}</span></button>)}{!shown.length&&<p>Nothing found</p>}{shown.length>most&&<p>The first {most} of {shown.length}. Type to narrow them.</p>}</div></div>,document.body)}</span>
}
