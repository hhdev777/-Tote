// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import standard from '../lib/pins.json';
import {api,useSession} from './api';
import {linksOf,useMenu} from './menu';
import {ShapeIcon,X} from './ToteIcons';
import WorkIcon from './WorkIcons';
import {Adder,Grip,useDrag} from './drag';

/** The functions pinned to the home page: those of the role, until someone arranges their own. Only what they may open is there. */
export default function Pins(){
 const {boot,go}=useSession(),links=linksOf(useMenu()),[own,setOwn]=useState<string[]|null>(Array.isArray(boot.prefs?.pins)?boot.prefs.pins as string[]:null),[edit,setEdit]=useState(false);
 const byCode=new Map(links.map(item=>[item.code!,item.label])),codes=(own||(standard as Record<string,string[]>)[boot.user!.role]||[]).filter(code=>byCode.has(code)),rest=links.filter(item=>!codes.includes(item.code!));
 const keep=(next:string[]|null)=>{setOwn(next);if(boot.prefs)boot.prefs.pins=next;api('prefs.save',{key:'pins',value:next}).catch(()=>{})},{all,bind,keys}=useDrag(codes,keep);
 if(!links.length)return null;
 return <section className="pn" aria-label="Pinned"><header><h2><ShapeIcon name="pushpin" size={16}/>Pinned</h2><div>{edit&&<button type="button" className="sx-pill" disabled={!own} onClick={()=>keep(null)}>Back to standard</button>}<button type="button" className={'sx-pill'+(edit?' cw-main':'')} onClick={()=>setEdit(!edit)}>{edit?'Done':'Change pins'}</button></div></header>
  {codes.length?<div className="pn-all">{all.map(code=>{const label=byCode.get(code)!,inside=<><i><WorkIcon code={code} size={30}/></i><b>{label}</b></>;
   return edit?<div key={code} className="pn-one pn-held" {...bind(code)}><Grip label={label} onKeyDown={keys(code)}/>{inside}<button type="button" className="pn-off" aria-label={`Unpin ${label}`} title="Unpin" onClick={()=>keep(codes.filter(one=>one!==code))}><X size={14}/></button></div>:<button type="button" key={code} className="pn-one" onClick={()=>go(code)}>{inside}</button>})}</div>:<p className="cw-note">Nothing is pinned. Press Change pins to add a function.</p>}
  {edit&&<div className="pn-add"><Adder label="Pin a function" items={rest.map(item=>({code:item.code!,label:item.label}))} onAdd={code=>keep([...codes,code])}/></div>}
 </section>
}
