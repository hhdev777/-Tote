// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {createContext,useContext,useEffect,useRef,type SyntheticEvent} from 'react';
import {useMenu} from './menu';
import {ChevronRight} from './ToteIcons';
import './tote-popup.css';
type Level={label:string;code?:string;children?:Level[]};
export const ToteGo=createContext<((code:string)=>void)|null>(null);
/* Keeps an open list inside the page. */
function fit(event:SyntheticEvent<HTMLDetailsElement>){const list=event.currentTarget.querySelector<HTMLElement>('.sp-crumb-menu');if(!event.currentTarget.open||!list)return;list.style.left='0';const over=list.getBoundingClientRect().right-innerWidth+8;if(over>0)list.style.left=-over+'px'}
export default function ToteCrumbs({crumbs}:{crumbs:string[]}){
 const go=useContext(ToteGo),nav=useRef<HTMLElement>(null),shut=(keep?:EventTarget|null)=>nav.current?.querySelectorAll<HTMLDetailsElement>('.sp-crumb[open]').forEach(item=>{if(!keep||!item.contains(keep as Node))item.open=false});
 useEffect(()=>{const away=(event:PointerEvent)=>shut(event.target);const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')shut()};document.addEventListener('pointerdown',away);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',escape)}},[]);
 const draw=(level:Level,i:number):React.ReactNode=>level.children?<details key={i}><summary><ChevronRight size={12}/>{level.label}</summary><div>{level.children.map(draw)}</div></details>:<button type="button" key={i} disabled={!level.code||!go} onClick={()=>{shut();go!(level.code!)}}>{level.label}</button>;
 const menu=useMenu(),tree:Level[]=menu.map(area=>({label:area.label,children:area.groups.map(group=>({label:group.label,children:(group.columns as Level[][]).flat()}))}));
 let levels=tree;
 return <nav ref={nav} className="sx-crumbs" aria-label="Breadcrumb">{crumbs.map((label,i)=>{if(i)levels=levels.find(level=>level.label===label)?.children||[];return <span key={i}>{i>0&&<ChevronRight size={12}/>}<details className="sp-crumb" onToggle={fit}><summary>{label}</summary><div className="sp-crumb-menu">{levels.map(draw)}</div></details></span>})}</nav>
}
