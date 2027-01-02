// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {usePlace} from './Pick';
import {Text} from './parts';
import {Search} from './ToteIcons';
import {api} from './api';
/** A code with its name. */
export type Named={code:string;name:string};
const same=(one:string,two:string)=>one.trim().toLowerCase()===two.trim().toLowerCase();
/** Something with a code and a name, such as a customer, a supplier or an account. Typing shows what matches, and the glass shows them all; a press in the field opens
 *  nothing. Leaving the field takes the one that is meant, when the code or the whole name is right. */
export default function Find({label,value,onChange,onPick,options,width=180,required,bare,what='Nobody has this code or name'}:{label:string;value:string;onChange:(code:string)=>void;/** Once one is meant for certain. */onPick?:(code:string)=>void;/** Who to choose from. Without it, every customer and supplier this person may see. */options?:Named[];width?:number;required?:boolean;/** In a line of a table. */bare?:boolean;/** What it says when nothing matches. */what?:string}){
 const field=useRef<HTMLSpanElement>(null),panel=useRef<HTMLDivElement>(null),{place,open,close}=usePlace(field,panel),[all,setAll]=useState<Named[]>([]),[term,setTerm]=useState<string|null>(null),[left,setLeft]=useState(false),[spot,setSpot]=useState(-1),id=useId(),list=options||all,taken=useRef(value);
 useEffect(()=>{if(!options)api('parties.list').then(got=>setAll(got.parties)).catch(()=>{})},[!options]);
 const meant=(text:string)=>{const codes=list.filter(one=>same(one.code,text)),names=codes.length?codes:list.filter(one=>same(one.name,text));return text.trim()&&names.length===1?names[0]:undefined},now=meant(value),wrong=!now&&!!value.trim()&&left&&!!list.length,input=()=>field.current!.querySelector('input')!;
 const take=(code:string)=>{setLeft(false);if(code!==value)onChange(code);if(code!==taken.current){taken.current=code;onPick?.(code)}},settle=()=>{const one=meant(value);setLeft(true);if(one)take(one.code);else taken.current=value};
 // Left before the names were here: it is settled once they are
 useEffect(()=>{if(left&&all.length)settle()},[all]);
 const choose=(code:string)=>{close();input().focus();take(code)};
 // The words of the glass, or those in the field itself
 const typing=term===null,word=(typing?value:term).trim().toLowerCase(),shown=list.filter(one=>!word||one.code.toLowerCase().includes(word)||one.name.toLowerCase().includes(word)),most=200,last=Math.min(shown.length,most)-1;
 const type=(text:string)=>{setLeft(false);setSpot(-1);onChange(text);if(document.activeElement!==input())return;setTerm(null);if(text.trim()&&list.length){if(!place)open()}else if(place)close()};
 const keys=(event:KeyboardEvent)=>{const own=field.current!.contains(event.target as Node)&&(event.target as Element).tagName==='INPUT';if(!own&&!panel.current?.contains(event.target as Node))return;
  if(place&&(event.key==='ArrowDown'||event.key==='ArrowUp')){event.preventDefault();const next=Math.max(0,Math.min(last,spot+(event.key==='ArrowDown'?1:-1)));setSpot(next);panel.current!.querySelectorAll('.tp-list button')[next]?.scrollIntoView({block:'nearest'})}
  else if(event.key==='Enter'&&(event.target as Element).tagName==='INPUT'){const one=place&&spot>=0?shown[spot]:own?meant(value):last===0?shown[0]:undefined;if(one&&(place||one.code!==value)){event.preventDefault();choose(one.code)}else if(!own)event.preventDefault()}};
 const glass=<button type="button" aria-label={`Search ${label}`} title={`Search ${label}`} aria-haspopup="dialog" aria-expanded={!!place} aria-controls={id} onClick={event=>{event.preventDefault();setTerm('');setSpot(-1);if(!place||!typing)open()}}><Search size={13}/></button>;
 return <span ref={field} className={bare?'fd-cell':'fd'} style={bare?{width}:undefined} onBlur={event=>{if((event.target as Element).tagName==='INPUT'&&field.current!.contains(event.target)){settle();if(place&&typing)close()}}} onKeyDown={keys}>
  {bare?<><span className={'sf-box'+(wrong?' fd-wrong':'')}><input aria-label={label} aria-invalid={wrong||undefined} maxLength={120} autoComplete="off" value={value} title={now?`${now.code} ${now.name}`:undefined} onChange={event=>type(event.target.value)}/>{glass}</span><small className={wrong?'fd-bad':undefined} title={now?.name}>{wrong?what:now?.name||''}</small></>
   :<Text label={label} width={width} limit={120} required={required} help={now?.name||(wrong?what:'Code or name')} value={value} onChange={type} after={glass}/>}
  {/* A window lies over the page, and what opens from it must lie in it */}
  {place&&createPortal(<div ref={panel} id={id} className="tp-panel fd-panel" role="dialog" aria-label={`Search ${label}`} style={place}>{!typing&&<label className="tp-search"><Search size={14}/><input type="search" autoFocus aria-label={`Search in ${label}`} placeholder="Code or name" value={term} onChange={event=>{setTerm(event.target.value);setSpot(-1)}}/></label>}
   <div className="tp-list" onPointerDown={event=>{if(typing)event.preventDefault()}} onMouseDown={event=>{if(typing)event.preventDefault()}}>{shown.slice(0,most).map((one,at)=><button type="button" key={one.code} className={at===spot?'fd-on':undefined} aria-current={one.code===value||undefined} onClick={()=>choose(one.code)}><b>{one.code}</b><span>{one.name}</span></button>)}{!shown.length&&<p>{typing?what:'Nothing found'}</p>}{shown.length>most&&<p>The first {most} of {shown.length}. Type to narrow them.</p>}</div></div>,field.current?.closest('dialog')||document.body)}</span>
}
