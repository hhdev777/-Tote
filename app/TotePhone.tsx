// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {Fragment,useEffect,useRef,useState} from 'react';
import {useMarks} from './marks';
import type {Item,Module} from './menu';
import {ArrowLeft,ChevronRight,Search,Star} from './ToteIcons';
type Row={label:string;/** Not a function of the menu, so nothing to mark. */plain?:boolean;code?:string;id?:string;rows?:Row[];star?:boolean};
const rowsOf=(item:Item):Row=>item.kind==='block'?{label:item.label,rows:(item.children||[]).map(rowsOf)}:{label:item.label,code:item.code,id:item.id};
// Tote lists a group's columns row by row.
const byRow=(columns:Item[][])=>Array.from({length:Math.max(0,...columns.map(c=>c.length))},(_,i)=>columns.flatMap(c=>c[i]?[rowsOf(c[i])]:[])).flat();
const functionsOf=(rows:Row[]):Row[]=>rows.flatMap(row=>row.rows?functionsOf(row.rows):[row]);
export function TotePhoneNavigation({modules,onNavigate,onClose}:{modules:Module[];onNavigate:(code:string)=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[path,setPath]=useState<Row[]>([]),[searching,setSearching]=useState(false),[query,setQuery]=useState('');
 useEffect(()=>{const element=dialog.current;if(element&&!element.open)element.showModal();return()=>element?.close()},[]);
 const areas:Row[]=modules.map(m=>({label:m.label,rows:m.groups.map(g=>({label:g.label,rows:byRow(g.columns)}))}));
 const {has,toggle,shown}=useMarks(),top:Row[]=[{label:'Your profile',code:'PROFILE',plain:true},...(shown.length?[{label:'Favorites',rows:shown.map(item=>({label:item.own,code:item.code,id:item.id}))}]:[]),...areas];
 const level=path.at(-1),term=query.trim().toLowerCase();
 const rows=searching?(term?functionsOf(areas).filter(row=>row.label.toLowerCase().includes(term)):[]):level?.rows||top;
 function back(){if(searching){setSearching(false);setQuery('')}else if(path.length)setPath(path.slice(0,-1));else onClose()}
 return <dialog ref={dialog} className="tote-phone-nav" aria-label="Navigation page" onCancel={e=>{e.preventDefault();back()}}>
  <header><button aria-label="Back" onClick={back}><ArrowLeft size={22}/></button>{searching?<input key="search" autoFocus type="search" placeholder="Search" aria-label="Search functions" value={query} onChange={e=>setQuery(e.target.value)}/>:<><h2>{level?.label||'Navigation page'}</h2><button aria-label="Search functions" onClick={()=>setSearching(true)}><Search size={22}/></button></>}</header>
  {!searching&&<p>All</p>}
  <div className="tote-phone-rows">{rows.map((row,index)=><Fragment key={row.label+index}>{row.rows?<button onClick={()=>setPath([...path,row])}><span>{row.label}</span><i aria-hidden="true"><ChevronRight size={14}/></i></button>:<div className="tote-phone-function"><button onClick={()=>{if(row.code){onNavigate(row.code);onClose()}}}><span>{row.label}</span></button>{row.code&&!row.plain&&<button className="tote-phone-star" aria-pressed={has(row.code)} aria-label={(has(row.code)?'Remove from favorites: ':'Add to favorites: ')+row.label} onClick={()=>toggle(row.code!)}><Star size={18} fill={has(row.code)?'currentColor':'none'}/></button>}</div>}</Fragment>)}</div>
 </dialog>
}
