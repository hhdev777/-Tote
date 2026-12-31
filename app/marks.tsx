// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
// Favourites: the star of the open function, the list beside it, the toolbar at the top, and the window to arrange them. Kept with the login, so they follow the person to any device.
import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {api,type Boot} from './api';
import type {Item} from './menu';
import {ArrowDown,ArrowUp,ChevronDown,Menu as Grip,Pencil,Star,Trash2,X} from './ToteIcons';
import './marks.css';

/** One favourite, under the name its owner gave it, or a line between two of them. */
type Mark={code:string;name?:string}|{line:true};
export type Marked=Item&{code:string;own:string};
type Kept={list:Mark[];bar:boolean};
type Marks={list:Mark[];bar:boolean;shown:Marked[];has:(code:string)=>boolean;toggle:(code:string)=>void;keep:(more:Partial<Kept>)=>void;labelOf:(code:string)=>string};
/** What a new person starts with, as far as they may open it. */
const START=['QUOTES','ORDERS','DELIVERIES','INVOICES','PURCHASE_ORDERS','STOCK','ITEM_LIST','CUSTOMER_HUB'];
const isLine=(mark:Mark):mark is {line:true}=>'line' in mark;
const Context=createContext<Marks|null>(null);
export const useMarks=()=>useContext(Context)!;
/** What was marked in this browser before favourites were kept with the login. */
const before=(links:Item[]):Mark[]=>{let old:Record<string,boolean>={};try{old=JSON.parse(localStorage.getItem('tote-bookmarks')||'{}')||{}}catch{}const found=links.filter(item=>old[item.id]);return found.length?found.map(item=>({code:item.code!})):START.map(code=>({code}))};
export function MarksProvider({boot,links,children}:{boot:Boot;links:Item[];children:ReactNode}){
 const saved=boot.prefs?.marks as Kept|undefined,[kept,setKept]=useState<Kept|null>(null),now:Kept=kept||saved||{list:before(links),bar:true};
 const keep=(more:Partial<Kept>)=>{const next={...now,...more};setKept(next);if(boot.prefs)boot.prefs.marks=next;api('prefs.save',{key:'marks',value:next}).catch(()=>{})};
 const value=useMemo<Marks>(()=>{const byCode=new Map(links.map(item=>[item.code!,item])),has=(code:string)=>now.list.some(one=>!isLine(one)&&one.code===code);
  return {...now,has,keep,labelOf:code=>byCode.get(code)?.label||code,toggle:code=>keep({list:has(code)?now.list.filter(one=>isLine(one)||one.code!==code):[...now.list,{code}]}),shown:now.list.flatMap(one=>{const item=isLine(one)?undefined:byCode.get(one.code);return item?[{...item,code:item.code!,own:(one as {name?:string}).name||item.label}]:[]})}},[kept,saved,links,boot]);
 return <Context.Provider value={value}>{children}</Context.Provider>
}
/** The toolbar at the top of the screen. */
export function Toolbar({code,go}:{code:string;go:(code:string)=>void}){
 const {shown,bar}=useMarks();if(!bar)return null;
 return <nav className="tote-bookmarks" aria-label="Favorites">{shown.map(item=><button type="button" key={item.code} title={item.own===item.label?undefined:item.label} aria-current={item.code===code?'page':undefined} onClick={()=>go(item.code)}>{item.own}</button>)}{!shown.length&&<span>Open a function and press its star to keep it here.</span>}</nav>
}
/** The star of the function that is open, and the arrow with the list. */
export function StarMenu({code,go}:{code:string;go:(code:string)=>void}){
 const {list,shown,has,toggle,bar,keep,labelOf}=useMarks(),[open,setOpen]=useState(false),[manage,setManage]=useState(false),box=useRef<HTMLDivElement>(null),known=labelOf(code)!==code,on=has(code),label=known?`${on?'Remove from favorites':'Add to favorites'}: ${labelOf(code)}`:'Open a function to add it to your favorites';
 useEffect(()=>{if(!open)return;const press=(event:PointerEvent)=>{if(!box.current?.contains(event.target as Node))setOpen(false)},key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};document.addEventListener('pointerdown',press);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',press);document.removeEventListener('keydown',key)}},[open]);
 return <div ref={box} className="mk"><button type="button" className="mk-star" aria-pressed={on} aria-label={label} title={label} disabled={!known} onClick={()=>toggle(code)}><Star size={20} fill={on?'currentColor':'none'}/></button><button type="button" className="mk-arrow" aria-label="Favorites" title="Favorites" aria-expanded={open} onClick={()=>setOpen(!open)}><ChevronDown size={14}/></button>
  {open&&<div className="mk-list" role="menu" aria-label="Favorites">{list.map((one,at)=>{if(isLine(one))return <hr key={'line'+at}/>;const item=shown.find(item=>item.code===one.code);return item&&<button type="button" role="menuitem" key={one.code} onClick={()=>{setOpen(false);go(one.code)}}>{item.own}</button>})}{!shown.length&&<p>No favorites yet. Open a function and press its star.</p>}
   <footer><button type="button" role="menuitem" className="mk-bar" onClick={()=>{keep({bar:!bar});setOpen(false)}}>{bar?'Hide Favorites toolbar':'Show Favorites toolbar'}</button><button type="button" role="menuitem" onClick={()=>{setOpen(false);setManage(true)}}>Manage bookmarks</button></footer></div>}
  {manage&&<Manage onClose={()=>setManage(false)}/>}</div>
}
/** The order, the names and the lines of the favourites. Every change is kept at once. */
function Manage({onClose}:{onClose:()=>void}){
 const {list,shown,keep,labelOf}=useMarks(),dialog=useRef<HTMLDialogElement>(null),[edit,setEdit]=useState(-1),[name,setName]=useState(''),[held,setHeld]=useState(-1),[sure,setSure]=useState(false);
 useEffect(()=>{const element=dialog.current;if(element&&!element.open)element.showModal();return()=>element?.close()},[]);
 const known=(one:Mark)=>isLine(one)||shown.some(item=>item.code===one.code),move=(from:number,to:number)=>{if(to<0||to>=list.length||from===to)return;const next=[...list];next.splice(to,0,...next.splice(from,1));setEdit(-1);keep({list:next})};
 const rename=(at:number)=>{const one=list[at] as {code:string},clean=name.trim().slice(0,40);keep({list:list.map((other,i)=>i===at?{code:one.code,...(clean&&clean!==labelOf(one.code)?{name:clean}:{})}:other)});setEdit(-1)};
 const tool=(label:string,icon:ReactNode,run:()=>void,off=false)=><button type="button" className="mk-tool" aria-label={label} title={label} disabled={off} onClick={run}>{icon}</button>;
 return createPortal(<dialog ref={dialog} className="mk-manage" aria-label="Manage bookmarks" onCancel={event=>{event.preventDefault();onClose()}}>
  <header><h2>Manage bookmarks</h2>{tool('Close',<X size={16}/>,onClose)}</header><p>Drag a line, or use its arrows, to change the order. A separator shows in the list only, not on the toolbar.</p>
  <div className="mk-rows">{list.map((one,at)=>{if(!known(one))return null;const label=isLine(one)?'separator':one.name||labelOf(one.code);
   return <div key={isLine(one)?'line'+at:one.code} className={'mk-row'+(held===at?' mk-held':'')} draggable={edit!==at} onDragStart={event=>{setHeld(at);event.dataTransfer.effectAllowed='move'}} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();if(held>=0)move(held,at);setHeld(-1)}} onDragEnd={()=>setHeld(-1)}><i aria-hidden="true"><Grip size={14}/></i>
    {edit===at?<form onSubmit={event=>{event.preventDefault();rename(at)}}><input autoFocus aria-label={`Name of ${label}`} value={name} maxLength={40} onChange={event=>setName(event.target.value)} onBlur={()=>rename(at)}/></form>:isLine(one)?<span className="mk-line" aria-label="Separator"/>:<span>{label}</span>}
    <div className="mk-tools">{tool(`Move ${label} up`,<ArrowUp size={14}/>,()=>move(at,at-1),!at)}{tool(`Move ${label} down`,<ArrowDown size={14}/>,()=>move(at,at+1),at===list.length-1)}{!isLine(one)&&<>{tool(`Rename ${label}`,<Pencil size={14}/>,()=>{setName(label);setEdit(at)})}{tool(`Add a separator below ${label}`,<b>–</b>,()=>keep({list:[...list.slice(0,at+1),{line:true},...list.slice(at+1)]}))}</>}{tool(`Remove ${label}`,<Trash2 size={14}/>,()=>{setEdit(-1);keep({list:list.filter((_,i)=>i!==at)})})}</div></div>})}{!shown.length&&<p>No favorites. Open a function and press its star, or press a star in the menu.</p>}</div>
  <footer><button type="button" className="sx-pill cw-main" onClick={onClose}>Done</button>{list.length>0&&<button type="button" className="sx-pill" onClick={()=>{if(sure)keep({list:[]});setSure(!sure)}}>{sure?'Yes, clear them all':'Clear all'}</button>}</footer></dialog>,document.body)
}
