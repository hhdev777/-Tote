// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {amount,api,useSession} from './api';
import {DOCUMENTS} from './Documents';
import {ADMIN} from './People';
import {Bell,X} from './ToteIcons';

type Row=Record<string,any>;
type Told={events:Row[];now:{expired:number;expiring:number;short:number;discounts:number};days:number;unread:number};
const IDLE=5*60000,EVERY=20000,STAYS=10000,plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
export const clock=(time:number)=>new Date(time*1000).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
/** What happened, in words. */
export function wordsOf(event:Row):string{
 const name=event.kind==='invoice'?'Invoice':event.kind==='period'?'Period to':DOCUMENTS[event.kind]?.title||event.kind;
 return event.type==='Samples'?`Samples on order ${event.number}`:event.type.startsWith('Discount')?`${event.type} on invoice ${event.number}`:`${name} ${event.number} ${event.type.toLowerCase()}`;
}
/** The bell: every new invoice as it is made, discounts to approve, goods that expire and stock that is too low. */
export default function Alerts(){
 const {boot,can,go,refresh}=useSession(),[told,setTold]=useState<Told|null>(null),[signs,setSigns]=useState<{unread:number;signs:Row[]}>({unread:0,signs:[]}),moved=useRef(Date.now()),signed=useRef(0),admin=boot.user!.role===ADMIN,[open,setOpen]=useState(false),[toasts,setToasts]=useState<Row[]>([]),last=useRef<number|null>(null),box=useRef<HTMLDivElement>(null);
 const site=(code:string)=>boot.sites?.find(one=>one.code===code)?.name||code;
 const look=useCallback(async()=>{
  if(document.hidden)return;
  try{const got=await api('alerts',{idle:Date.now()-moved.current>IDLE}) as Told,newest=got.events[0]?.id||0;if(last.current!==null){const fresh=got.events.filter(event=>event.id>last.current!).slice(0,3);if(fresh.length){setToasts(all=>[...fresh,...all].slice(0,3));setTimeout(()=>setToasts(all=>all.filter(one=>!fresh.includes(one))),STAYS)}}last.current=newest;setTold(got);
   if(admin){const found=await api('signs.list') as {unread:number;signs:Row[]},one=found.signs[0];setSigns(found);if(one&&one.last>signed.current){signed.current=one.last;const row={...one,sign:true};setToasts(all=>[row,...all.filter(other=>!other.sign)].slice(0,3));setTimeout(()=>setToasts(all=>all.filter(other=>other!==row)),STAYS)}}}
  catch(problem){if((problem as {status?:number}).status===401)refresh()}
 },[refresh,admin]);
 useEffect(()=>{const move=()=>{moved.current=Date.now()};for(const kind of ['pointermove','pointerdown','keydown','wheel'])addEventListener(kind,move,{passive:true});return()=>{for(const kind of ['pointermove','pointerdown','keydown','wheel'])removeEventListener(kind,move)}},[]);
 useEffect(()=>{look();const timer=setInterval(look,EVERY);document.addEventListener('visibilitychange',look);addEventListener('tote-saved',look);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',look);removeEventListener('tote-saved',look)}},[look]);
 useEffect(()=>{if(!open)return;const press=(event:PointerEvent)=>{if(!box.current?.contains(event.target as Node))setOpen(false)},key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};document.addEventListener('pointerdown',press);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',press);document.removeEventListener('keydown',key)}},[open]);
 async function toggle(){if(!open&&told?.unread){setTold({...told,unread:0});api('alerts.seen',{id:told.events[0].id}).catch(()=>{})}setOpen(!open)}
 const to=(code:string,rest?:Record<string,string>)=>{setOpen(false);setToasts([]);go(code,rest)},see=(event:Row)=>{const kind=event.kind,may=can(kind==='order'?'orders.view':'invoices.view');return may?()=>to(DOCUMENTS[kind].code,{number:event.number}):undefined};
 const now=told?.now,todo:[string,string][]=now?[...(signs.unread?[[plural(signs.unread,'sign that someone copies the app','signs that someone copies the app'),'USER_LOG'] as [string,string]]:[]),...(now.expired?[[plural(now.expired,'batch has expired','batches have expired'),'EXPIRY'] as [string,string]]:[]),...(now.expiring?[[`${plural(now.expiring,'batch expires','batches expire')} within ${told!.days} days`,'EXPIRY'] as [string,string]]:[]),...(now.short?[[plural(now.short,'item is below its minimum stock','items are below their minimum stock'),'MINIMUM'] as [string,string]]:[]),...(now.discounts?[[plural(now.discounts,'discount waits for approval','discounts wait for approval'),'DISCOUNTS'] as [string,string]]:[])]:[],count=(told?.unread||0)+todo.length;
 const line=(event:Row)=>{if(event.sign)return <button type="button" onClick={()=>to('USER_LOG')}><b>{event.what}</b><small>{[event.name||'Not signed in',event.ip==='127.0.0.1'?'This computer':event.ip,clock(event.last)].join(' · ')}</small></button>;const run=see(event),inside=<><b>{wordsOf(event)}</b><small>{[site(event.site),event.partyName,event.amount&&`${amount(event.amount)} ${event.currency}`,event.user,clock(event.time)].filter(Boolean).join(' · ')}</small></>;return run?<button type="button" onClick={run}>{inside}</button>:<div>{inside}</div>};
 return <div ref={box} className="ta"><button type="button" className="tote-profile-icon" aria-label={count?`Alerts: ${count}`:'Alerts'} aria-expanded={open} title="Alerts" onClick={toggle}><Bell size={20}/>{count>0&&<b className="ta-count">{count>99?'99+':count}</b>}</button>
  {open&&<div className="ta-panel" role="dialog" aria-label="Alerts"><h2>Alerts</h2>{todo.length>0&&<section><h3>Needs attention</h3>{todo.map(([said,code])=><button type="button" key={said} onClick={()=>to(code)}><b>{said}</b></button>)}</section>}<section><h3>What happened</h3>{told?.events.length?told.events.map(event=><div key={event.id}>{line(event)}</div>):<p>Nothing yet.</p>}</section></div>}
  {toasts.length>0&&<div className="ta-toasts" role="status">{toasts.map(event=><div key={event.id}>{line(event)}<button type="button" className="ta-shut" aria-label="Close" onClick={()=>setToasts(all=>all.filter(one=>one!==event))}><X size={14}/></button></div>)}</div>}</div>
}
