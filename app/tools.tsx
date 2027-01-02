// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {isValidElement,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactElement,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import type {Item} from './lines';
import {Columns,Filter,ArrowDown,ArrowUp,Maximize,RotateCcw} from './ToteIcons';
import {LIST_OPERATORS,listMatches} from '../lib/tote-list';
/** What a column is asked for: words held against it by a sign, from and to, or some of its values. */
type Asked={words?:string;sign?:string;from?:string;to?:string;only?:string[]};
type Kind='text'|'number'|'date';
/** A column as the tools see it. Without its text it is not sorted or filtered. */
export type Head<T>={label:string;right?:boolean;text?:(row:T)=>string};
/** From this many lines on, a table has the row of tools over it. */
const FEW=6,MOST=200,KEPT='tote-columns';
const SIGNS=(LIST_OPERATORS as [string,string][]).filter(one=>one[0]!=='all');
/** The words in a cell. A field or a picture has none. */
export function textOf(node:ReactNode):string{
 if(typeof node==='string'||typeof node==='number')return String(node);if(Array.isArray(node))return node.map(textOf).join('');
 return isValidElement(node)&&!['select','input','svg'].includes(node.type as string)?textOf((node as ReactElement<{children?:ReactNode}>).props.children):'';
}
const blank=(text:string)=>/^[-–]?$/.test(text.trim()),
 /** A date as it is compared, with its time after it. */
 dated=(text:string)=>{const found=/^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(text.trim());return found?`${found[3]}-${found[2]}-${found[1]}${found[4]}`:null},
 /** A figure, also with its currency or a sign after it. */
 figure=(text:string)=>{const found=/^(-?[\d,]*\.?\d+)( ?[A-Z]{3}| ?%)?$/.exec(text.trim());return found?Number(found[1].replaceAll(',','')):null};
/** What a column holds: dates or figures when every cell with something in it is one. */
function kindOf(cells:string[],right?:boolean):Kind{const full=cells.filter(one=>!blank(one));return !full.length?'text':full.every(one=>dated(one)!==null)?'date':right&&full.every(one=>figure(one)!==null)?'number':'text'}
const words=new Intl.Collator('en',{numeric:true,sensitivity:'base'}),valueOf=(kind:Kind,text:string)=>blank(text)?null:kind==='date'?dated(text):kind==='number'?figure(text):text.trim(),
 /** Empty cells come last, whichever way. */
 compare=(a:string|number|null,b:string|number|null,down:boolean)=>a===null||b===null?a===b?0:a===null?1:-1:(typeof a==='number'&&typeof b==='number'?a-b:words.compare(String(a),String(b)))*(down?-1:1),
 asks=(one?:Asked)=>!!one&&!!(one.words?.trim()||one.from||one.to||one.only?.length);
function lets(one:Asked,kind:Kind,text:string){
 if(one.words?.trim()&&!listMatches(text,one.words,one.sign||'contains')||one.only?.length&&!one.only.includes(text.trim()))return false;if(!one.from&&!one.to)return true;
 const value=valueOf(kind,text);if(value===null)return false;if(kind==='date')return (!one.from||String(value).slice(0,10)>=one.from)&&(!one.to||String(value).slice(0,10)<=one.to);
 const least=one.from?figure(one.from):null,most=one.to?figure(one.to):null;return (least===null||Number(value)>=least)&&(most===null||Number(value)<=most)
}
/** The columns put away on a page, kept in this browser. */
const away=():Record<string,string[]>=>{try{return JSON.parse(localStorage.getItem(KEPT)||'{}')||{}}catch{return {}}};
/** The tools every table shares: in order by a column, narrowed by what its columns hold, words looked for in all of them, and the columns to show. */
export function useTools<T>({label,heads,rows,still,onFull}:{label:string;heads:Head<T>[];rows:T[];/** Its order is its meaning, or its lines are being typed: only its columns are chosen. */still?:boolean;/** Shows it over the whole screen. */onFull?:()=>void}){
 const [find,setFind]=useState(''),[order,setOrder]=useState<{key:string;down:boolean}|null>(null),[asked,setAsked]=useState<Record<string,Asked>>({}),[open,setOpen]=useState<{at:number;by:Element}|null>(null),place=()=>`${new URLSearchParams(location.search).get('screen')||new URLSearchParams(location.search).get('page')||''} ${label}`,[gone,setGone]=useState<string[]>(()=>{try{return away()[place()]||[]}catch{return []}});
 // Two columns can share a name
 const keys=heads.map((one,at)=>{const nth=heads.slice(0,at).filter(other=>other.label===one.label).length;return one.label+(nth?` ${nth+1}`:'')}),usable=(at:number)=>!still&&!!heads[at]?.text&&!!heads[at].label,kinds=new Map<number,Kind>(),kind=(at:number)=>{let found=kinds.get(at);if(!found){found=kindOf(rows.map(heads[at].text!),heads[at].right);kinds.set(at,found)}return found};
 const sought=still?'':find.trim().toLowerCase(),filters=keys.flatMap((key,at)=>usable(at)&&asks(asked[key])?[at]:[]),sorted=order?keys.findIndex((key,at)=>key===order.key&&usable(at)):-1,narrowed=!!sought||filters.length>0;
 let found=narrowed?rows.filter(row=>filters.every(at=>lets(asked[keys[at]],kind(at),heads[at].text!(row)))&&(!sought||heads.some(one=>one.text?.(row).toLowerCase().includes(sought)))):rows;
 if(sorted>=0){const how=kind(sorted);found=found.map((row,at)=>({row,at,value:valueOf(how,heads[sorted].text!(row))})).sort((a,b)=>compare(a.value,b.value,order!.down)||a.at-b.at).map(one=>one.row)}
 const hides=(at:number)=>at>0&&gone.includes(keys[at]),clear=()=>{setFind('');setOrder(null);setAsked({})},active=narrowed||sorted>=0,
  turn=(at:number)=>setOrder(order?.key!==keys[at]?{key:keys[at],down:false}:order.down?null:{key:keys[at],down:true}),
  show=(at:number,shown:boolean)=>{const next=shown?gone.filter(one=>one!==keys[at]):[...gone,keys[at]];setGone(next);try{const {[place()]:_,...rest}=away();localStorage.setItem(KEPT,JSON.stringify(next.length?{...rest,[place()]:next}:rest))}catch{}},
  choose=(by:Element)=>setOpen(open?.at===-1?null:{at:-1,by}),many=heads.filter(one=>one.label).length>2;
 return {found,narrowed,active,hides,/** More lines are needed: something is asked of all of them. */whole:active||!!open&&open.at>=0,
  /** The words of a heading, which put the lines in order, and the funnel that narrows them. */
  head:(at:number)=>!usable(at)||rows.length<2&&!active?heads[at].label:<span className="tt-head"><button type="button" className="bb-sort" title={`Put in order by ${heads[at].label}`} onClick={()=>turn(at)}>{heads[at].label}{sorted===at&&(order!.down?<ArrowDown size={12}/>:<ArrowUp size={12}/>)}</button><button type="button" className="tt-funnel" aria-haspopup="dialog" aria-expanded={open?.at===at} aria-pressed={asks(asked[keys[at]])} aria-label={`Filter ${heads[at].label}`} title={`Filter ${heads[at].label}`} onClick={event=>setOpen(open?.at===at?null:{at,by:event.currentTarget})}><Filter size={12}/></button></span>,
  sort:(at:number):'ascending'|'descending'|undefined=>sorted===at?order!.down?'descending':'ascending':undefined,
  /** What stands over the table, before and after the number of lines. */
  search:(from:number)=>!still&&(rows.length>=from||active)?<input type="search" aria-label={`Search in ${label}`} placeholder="Search" value={find} onChange={event=>setFind(event.target.value)}/>:null,
  buttons:(from:number)=><>{active&&<button type="button" className="sx-icon" aria-label={`Clear sorting and filters: ${label}`} title="Clear sorting and filters" onClick={clear}><RotateCcw size={16}/></button>}{(rows.length>=from||gone.length>0)&&many&&<button type="button" className="sx-icon" aria-haspopup="dialog" aria-expanded={open?.at===-1} aria-label={`Choose columns: ${label}`} title="Choose columns" onClick={event=>choose(event.currentTarget)}><Columns size={16}/></button>}{rows.length>=from&&onFull&&<button type="button" className="sx-icon" aria-label={`Full screen: ${label}`} title="Full screen" onClick={onFull}><Maximize size={16}/></button>}</>,
  /** The same, in the menu over the table. */
  items:(by:Element):Item[]=>[...(many?[['Choose columns',()=>setOpen({at:-1,by}),<Columns key="c" size={16}/>] as Item]:[]),...(onFull?[['Full screen',onFull,<Maximize key="f" size={16}/>] as Item]:[]),...(active?[['Clear sorting and filters',clear,<RotateCcw key="r" size={16}/>] as Item]:[])],
  layer:open&&<Panel key={open.at} by={open.by} title={open.at<0?'Columns':heads[open.at].label} close={()=>setOpen(null)}>{open.at<0?<div className="tt-list">{heads.map((one,at)=>at>0&&one.label?<label key={at}><input type="checkbox" checked={!gone.includes(keys[at])} onChange={event=>show(at,event.target.checked)}/><span>{one.label}</span></label>:null)}</div>
   :<Narrow label={heads[open.at].label} kind={kind(open.at)} cells={rows.map(heads[open.at].text!)} asked={asked[keys[open.at]]||{}} onAsk={next=>setAsked({...asked,[keys[open.at]]:next})} down={sorted===open.at?order!.down:null} onOrder={down=>setOrder(sorted===open.at&&order!.down===down?null:{key:keys[open.at],down})} onDone={()=>setOpen(null)}/>}</Panel>};
}
/** A small window under what opened it, or above it at the foot of the screen, and never over it: where there is little room it scrolls. */
function Panel({by,title,close,children}:{by:Element;title:string;close:()=>void;children:ReactNode}){
 const box=useRef<HTMLDivElement>(null),shut=useRef(close),[style,setStyle]=useState<CSSProperties>({top:0,left:0,visibility:'hidden'});shut.current=close;
 const put=()=>{const at=by.getBoundingClientRect();if(!by.isConnected||at.bottom<0||at.top>innerHeight)return shut.current();const own=box.current!,below=innerHeight-at.bottom-12,above=at.top-12,up=below<Math.min(own.scrollHeight,240)&&above>below,room=Math.max(120,up?above:below),next={left:Math.max(8,Math.min(at.left,document.documentElement.clientWidth-own.offsetWidth-8)),maxHeight:room,...(up?{bottom:innerHeight-at.top+4}:{top:at.bottom+4})};setStyle(was=>JSON.stringify(was)===JSON.stringify(next)?was:next)};
 useLayoutEffect(put); // The lines under it come and go while it is open
 useEffect(()=>{box.current!.querySelector<HTMLElement>('button,input')?.focus({preventScroll:true});const press=(event:Event)=>{if(!box.current?.contains(event.target as Node)&&!by.contains(event.target as Node))shut.current()},key=(event:KeyboardEvent)=>{if(event.key!=='Escape')return;event.preventDefault();event.stopPropagation();shut.current();(by as HTMLElement).focus?.()},moved=(event:Event)=>{if(!box.current?.contains(event.target as Node))put()};
  document.addEventListener('pointerdown',press,true);document.addEventListener('keydown',key,true);addEventListener('scroll',moved,true);addEventListener('resize',put);return()=>{document.removeEventListener('pointerdown',press,true);document.removeEventListener('keydown',key,true);removeEventListener('scroll',moved,true);removeEventListener('resize',put)}},[]);
 return createPortal(<div ref={box} className="tt-panel" role="dialog" aria-label={title} style={style}><b>{title}</b>{children}</div>,by.closest('dialog')||document.body)
}
/** What one column is asked for. Each change shows at once. */
function Narrow({label,kind,cells,asked,onAsk,down,onOrder,onDone}:{label:string;kind:Kind;cells:string[];asked:Asked;onAsk:(next:Asked)=>void;/** The way it is in order, or nothing. */down:boolean|null;onOrder:(down:boolean)=>void;onDone:()=>void}){
 const count=new Map<string,number>();for(const one of cells)if(one.trim())count.set(one.trim(),(count.get(one.trim())||0)+1);
 const values=[...count.keys()].sort((a,b)=>compare(valueOf(kind,a),valueOf(kind,b),false)),ticks=kind==='text'?values.filter(one=>listMatches(one,asked.words||'',asked.sign||'contains')||asked.only?.includes(one)):values.length<=60?values:[],says=kind==='number'?['Lowest first','Highest first']:kind==='date'?['Oldest first','Newest first']:['A to Z','Z to A'];
 return <><div className="tt-two">{says.map((one,at)=><button type="button" key={one} aria-pressed={down===!!at} onClick={()=>onOrder(!!at)}>{at?<ArrowDown size={12}/>:<ArrowUp size={12}/>}{one}</button>)}</div>
  {kind==='text'?<><select aria-label={`How ${label} is compared`} value={asked.sign||'contains'} onChange={event=>onAsk({...asked,sign:event.target.value})}>{SIGNS.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select><input type="search" aria-label={`Find in ${label}`} placeholder="Find" value={asked.words||''} onChange={event=>onAsk({...asked,words:event.target.value})}/></>
   :<div className="tt-two">{(['from','to'] as const).map(side=><label key={side}>{side==='from'?'From':'To'}<input type={kind==='date'?'date':'text'} inputMode={kind==='number'?'decimal':undefined} aria-label={`${label} ${side}`} value={asked[side]||''} onChange={event=>onAsk({...asked,[side]:event.target.value})}/></label>)}</div>}
  {ticks.length>0&&<div className="tt-list">{ticks.slice(0,MOST).map(one=><label key={one}><input type="checkbox" checked={!!asked.only?.includes(one)} onChange={event=>onAsk({...asked,only:event.target.checked?[...(asked.only||[]),one]:asked.only?.filter(other=>other!==one)})}/><span title={one}>{one}</span>{count.get(one)!>1&&<small>{count.get(one)}</small>}</label>)}{ticks.length>MOST&&<p>{`${ticks.length-MOST} more. Type to find one.`}</p>}</div>}
  <div className="tt-two tt-foot"><button type="button" disabled={!asks(asked)&&down===null} onClick={()=>{onAsk({});if(down!==null)onOrder(down)}}>Clear</button><button type="button" className="tt-done" onClick={onDone}>Done</button></div></>
}
export {FEW};
