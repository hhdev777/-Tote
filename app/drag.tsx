// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useLayoutEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import {GripVertical,Plus,Search} from './ToteIcons';
import WorkIcon from './WorkIcons';
import './drag.css';

type Held={id:string;x:number;y:number;dx:number;dy:number;moving:boolean};
/** Things put in another order by dragging them: the others make room as it passes, and the new order is kept when it is let go. With a finger it is taken by its grip, so that the page still scrolls. */
export function useDrag(ids:string[],onOrder:(ids:string[])=>void){
 const [live,setLive]=useState<string[]|null>(null),[held,setHeld]=useState(''),all=live||ids,spots=useRef(new Map<string,HTMLElement>()),was=useRef(new Map<string,[number,number]>()),grab=useRef<Held|null>(null);
 // Where a thing lies, without the movement it may be in
 const lies=(one:HTMLElement)=>{const inside=one.offsetParent as HTMLElement,box=inside.getBoundingClientRect();return {left:box.left+inside.clientLeft+one.offsetLeft-inside.scrollLeft,top:box.top+inside.clientTop+one.offsetTop-inside.scrollTop,width:one.offsetWidth,height:one.offsetHeight}};
 const follow=()=>{const now=grab.current,one=now&&spots.current.get(now.id);if(!now?.moving||!one)return;const at=lies(one);one.style.translate=`${now.x-now.dx-at.left}px ${now.y-now.dy-at.top}px`};
 useLayoutEffect(()=>{const still=matchMedia('(prefers-reduced-motion:reduce)').matches;for(const id of was.current.keys())if(!spots.current.has(id))was.current.delete(id);for(const [id,one] of spots.current){const before=was.current.get(id),now:[number,number]=[one.offsetLeft,one.offsetTop];was.current.set(id,now);if(before&&!still&&grab.current?.id!==id&&(before[0]!==now[0]||before[1]!==now[1]))one.animate([{transform:`translate(${before[0]-now[0]}px,${before[1]-now[1]}px)`},{transform:'none'}],{duration:200,easing:'cubic-bezier(.2,.8,.2,1)'})}follow()});
 const drop=(keep:boolean)=>{const now=grab.current,one=now&&spots.current.get(now.id);grab.current=null;if(one)one.style.translate='';setHeld('');if(live&&keep&&live.join()!==ids.join())onOrder(live);setLive(null)};
 const bind=(id:string)=>({ref:(one:HTMLElement|null)=>{if(one)spots.current.set(id,one);else spots.current.delete(id)},'data-held':held===id||undefined,
  onPointerDown:(event:PointerEvent<HTMLElement>)=>{const to=event.target as Element,grip=to.closest('.dg-grip');if(event.button||!grip&&(event.pointerType!=='mouse'||to.closest('button,input,label,a,select')))return;const at=lies(event.currentTarget);grab.current={id,x:event.clientX,y:event.clientY,dx:event.clientX-at.left,dy:event.clientY-at.top,moving:false};event.currentTarget.setPointerCapture(event.pointerId)},
  onPointerMove:(event:PointerEvent<HTMLElement>)=>{const now=grab.current;if(!now||now.id!==id)return;if(!now.moving&&Math.hypot(event.clientX-now.x,event.clientY-now.y)<5)return;if(!now.moving){now.moving=true;setHeld(id)}now.x=event.clientX;now.y=event.clientY;
   const over=all.find(one=>{const spot=one!==id&&spots.current.get(one);if(!spot)return false;const {left,top,width,height}=lies(spot);return now.x>=left&&now.x<=left+width&&now.y>=top&&now.y<=top+height});
   if(over){const next=all.filter(one=>one!==id);next.splice(all.indexOf(over),0,id);setLive(next)}else follow()},
  onPointerUp:()=>drop(true),onPointerCancel:()=>drop(false)});
 const keys=(id:string)=>(event:KeyboardEvent)=>{const by=event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:event.key==='ArrowDown'||event.key==='ArrowRight'?1:0,at=ids.indexOf(id);if(!by)return;event.preventDefault();if(at+by<0||at+by>=ids.length)return;const next=[...ids];[next[at],next[at+by]]=[next[at+by],next[at]];onOrder(next)};
 return {all,bind,keys};
}
/** What a thing is taken by: with the mouse, a finger, or the arrow keys. */
export const Grip=({label,onKeyDown}:{label:string;onKeyDown:(event:KeyboardEvent)=>void})=><button type="button" className="dg-grip" aria-label={`Move ${label}: drag it, or use the arrow keys`} title="Drag to move" onKeyDown={onKeyDown}><GripVertical size={16}/></button>;
export const Switch=({label,on,onChange}:{label:string;on:boolean;onChange:(on:boolean)=>void})=><input type="checkbox" role="switch" className="dg-switch" aria-label={label} checked={on} onChange={event=>onChange(event.target.checked)}/>;
/** The functions that can still be added, with their pictures and a search. */
export function Adder({label,items,onAdd}:{label:string;items:{code:string;label:string;area?:string}[];onAdd:(code:string)=>void}){
 const [term,setTerm]=useState(''),word=term.trim().toLowerCase(),shown=items.filter(item=>!word||item.label.toLowerCase().includes(word)||item.area?.toLowerCase().includes(word));
 return <div className="dg-add"><label className="dg-find"><Search size={16}/><input type="search" aria-label={label} placeholder={label} value={term} onChange={event=>setTerm(event.target.value)}/></label>
  <div className="dg-list">{shown.map(item=><button type="button" key={item.code} title={item.label} aria-label={`Add ${item.label}`} onClick={()=>onAdd(item.code)}><WorkIcon code={item.code} size={26}/><span>{item.label}{item.area&&<small>{item.area}</small>}</span><Plus size={16}/></button>)}{!shown.length&&<p>Nothing found</p>}</div></div>;
}
