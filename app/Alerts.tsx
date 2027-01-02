// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {amount,api,useSession} from './api';
import {hindrance,isOn,turnOff,turnOn} from './device';
import {DOCUMENTS,keyOf} from './Documents';
import {Choice,Text,Tick} from './parts';
import {Bell,X} from './ToteIcons';

type Row=Record<string,any>;
type Told={events:Row[];now:Record<string,number>;days:number;unread:number;snoozed:number;hidden:{item:string;snoozed:boolean;until:number;count:number}[]};
type View='now'|'snoozed'|'cleared'|'settings';
const VIEWS:[View,string][]=[['now','New'],['snoozed','Snoozed'],['cleared','Cleared'],['settings','Settings']],PLACE:Record<string,string>={signs:'USER_LOG',expired:'EXPIRY',expiring:'EXPIRY',short:'MINIMUM',discounts:'DISCOUNTS',branches:'STOCK_TRANSFERS'};
const KINDS:Record<string,string>={invoices:'Invoices',orders:'Samples and orders of branches',discounts:'Discounts',queries:'Queries on the accounts',stock:'Stock and expiry dates',signs:'Signs of copying'};
const IDLE=5*60000,EVERY=20000,STAYS=10000,plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
export const clock=(time:number)=>new Date(time*1000).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
/** What happened, in words. */
export function wordsOf(event:Row):string{
 if(event.kind==='query')return `${event.type}: ${event.number}`;
 const name=event.kind==='invoice'?'Invoice':event.kind==='period'?'Period to':DOCUMENTS[event.kind]?.title||event.kind;
 return event.type==='Branch order'?`${event.partyName} orders from the head office: ${event.number}`:event.type==='Samples'?`Samples on order ${event.number}`:event.type.startsWith('Discount')?`${event.type} on ${event.kind==='order'?'order':'invoice'} ${event.number}`:`${name} ${event.number} ${event.type.toLowerCase()}`;
}
/** When a snoozed alert comes back, in seconds. */
const LATER:[string,()=>number][]=[['1 hour',()=>Date.now()/1000+3600],['4 hours',()=>Date.now()/1000+4*3600],['Tomorrow 08:00',()=>morning(1)],['Next week',()=>morning((8-new Date().getDay())%7||7)]];
const morning=(days:number)=>{const day=new Date();day.setDate(day.getDate()+days);day.setHours(8,0,0,0);return day.getTime()/1000};
const need=(key:string,count:number,days:number)=>key==='signs'?plural(count,'sign that someone copies the app','signs that someone copies the app'):key==='expired'?plural(count,'batch has expired','batches have expired'):key==='expiring'?`${plural(count,'batch expires','batches expire')} within ${days} days`:key==='short'?plural(count,'item is below its minimum stock','items are below their minimum stock'):key==='branches'?plural(count,'branch order to send','branch orders to send'):plural(count,'discount waits for approval','discounts wait for approval');

/** What someone wants to be told, where, and for how long it stays. */
function Settings(){
 const [given,setGiven]=useState<Row|null>(null),[chosen,setChosen]=useState<Row|null>(null),[here,setHere]=useState(false),[said,setSaid]=useState(''),[bad,setBad]=useState(false),[busy,setBusy]=useState(false),why=hindrance();
 const take=(got:Row)=>{setGiven(got);setChosen(got.choices)},tell=(text:string,wrong=false)=>{setSaid(text);setBad(wrong)};
 useEffect(()=>{api('notices.get').then(take).catch(problem=>tell(problem.message,true));isOn().then(setHere).catch(()=>{})},[]);
 const run=async(work:()=>Promise<string>)=>{setBusy(true);tell('');try{tell(await work())}catch(problem){tell((problem as Error).message,true)}finally{setBusy(false)}};
 if(!given||!chosen)return <p role={bad?'alert':undefined}>{said||'Loading'}</p>;
 const set=(more:Row)=>setChosen({...chosen,...more}),kinds=chosen.kinds as string[];
 return <div className="ta-set">
  <section><h3>On this phone or computer</h3>{here?<p>They are on here, also when Tote is closed.</p>:why?<p>{why}</p>:<p>Get them here, also when Tote is closed.</p>}
   {(here||!why)&&<button type="button" className="sx-pill" disabled={busy} onClick={()=>run(async()=>{if(here){const got=await turnOff();if(got)setGiven(got);setHere(false);return 'Turned off on this device.'}setGiven(await turnOn(given.publicKey));setHere(true);return 'Turned on on this device.'})}>{here?'Turn off here':'Turn on here'}</button>}
   {given.devices.length>0&&<ul>{given.devices.map((one:Row)=><li key={one.id}><span><b>{one.name}</b><small>Since {clock(one.made)}</small></span><button type="button" className="ta-act" disabled={busy} onClick={()=>run(async()=>{setGiven(await api('device.remove',{id:one.id}));setHere(await isOn()&&given.devices.length>1);return 'Removed.'})}>Remove</button></li>)}</ul>}</section>
  <section><h3>By email</h3>{given.mailReady?<><Tick label="Send them to my email" checked={chosen.mail} onChange={mail=>set({mail})}/>{chosen.mail&&<Text label="Email address" type="email" limit={120} required value={chosen.email} onChange={email=>set({email})}/>}</>:<p>An administrator has to set up email first, and allow it, on the Email tab of the company profile.</p>}</section>
  <section><h3>What about</h3>{given.kinds.map((kind:string)=><Tick key={kind} label={KINDS[kind]} checked={kinds.includes(kind)} onChange={on=>set({kinds:on?[...kinds,kind]:kinds.filter(one=>one!==kind)})}/>)}<Tick label="Also what I do myself" checked={chosen.own} onChange={own=>set({own})}/></section>
  <section><h3>How long they stay under the bell</h3><Choice must label="Remove after" value={String(chosen.keep)} onChange={keep=>set({keep:Number(keep)})} options={[['1','1 day'],['7','7 days'],['30','30 days'],['90','90 days'],['0','Never']]}/><p>What you keep or snooze stays.</p></section>
  {said&&<p role={bad?'alert':'status'} className={bad?'ta-bad':'ta-good'}>{said}</p>}
  <footer><button type="button" className="sx-pill sx-primary" disabled={busy} onClick={()=>run(async()=>{take(await api('notices.save',{choices:chosen}));dispatchEvent(new Event('tote-saved'));return 'Saved.'})}>Save</button><button type="button" className="sx-pill" disabled={busy} onClick={()=>run(async()=>{const {reached}=await api('notices.test');return `Sent to ${reached.map((one:string)=>one==='email'?'your email':'your devices').join(' and ')}.`})}>Send a test</button></footer></div>
}
/** The bell: every new invoice as it is made, discounts to approve, goods that expire and stock that is too low. Each person keeps, clears, deletes or snoozes their own. */
export default function Alerts(){
 const {boot,can,go,refresh}=useSession(),[told,setTold]=useState<Told|null>(null),[other,setOther]=useState<Told|null>(null),[view,setView]=useState<View>('now'),[later,setLater]=useState(''),[sure,setSure]=useState(false),[failed,setFailed]=useState(''),[signs,setSigns]=useState<{unread:number;signs:Row[]}>({unread:0,signs:[]}),moved=useRef(Date.now()),signed=useRef<number|null>(null),owner=boot.owner===true,[open,setOpen]=useState(false),[toasts,setToasts]=useState<Row[]>([]),last=useRef<number|null>(null),box=useRef<HTMLDivElement>(null);
 const site=(code:string)=>boot.sites?.find(one=>one.code===code)?.name||code;
 const look=useCallback(async()=>{
  if(document.hidden)return;
  try{const got=await api('alerts',{idle:Date.now()-moved.current>IDLE}) as Told,newest=Math.max(0,...got.events.map(event=>event.id));if(last.current!==null){const fresh=got.events.filter(event=>event.id>last.current!).slice(0,3);if(fresh.length){setToasts(all=>[...fresh,...all].slice(0,3));setTimeout(()=>setToasts(all=>all.filter(one=>!fresh.includes(one))),STAYS)}}last.current=Math.max(newest,last.current||0);setTold(got);
   if(owner){const found=await api('signs.list') as {unread:number;signs:Row[]},one=found.signs[0];setSigns(found);if(one&&signed.current!==null&&one.last>signed.current){const row={...one,sign:true};setToasts(all=>[row,...all.filter(event=>!event.sign)].slice(0,3));setTimeout(()=>setToasts(all=>all.filter(event=>event!==row)),STAYS)}signed.current=one?.last||0}}
  catch(problem){if((problem as {status?:number}).status===401)refresh()}
 },[refresh,owner]);
 const load=useCallback(async(which:View)=>{if(which==='snoozed'||which==='cleared')setOther(await api('alerts',{view:which}) as Told)},[]);
 useEffect(()=>{const move=()=>{moved.current=Date.now()};for(const kind of ['pointermove','pointerdown','keydown','wheel'])addEventListener(kind,move,{passive:true});return()=>{for(const kind of ['pointermove','pointerdown','keydown','wheel'])removeEventListener(kind,move)}},[]);
 useEffect(()=>{look();const timer=setInterval(look,EVERY);document.addEventListener('visibilitychange',look);addEventListener('tote-saved',look);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',look);removeEventListener('tote-saved',look)}},[look]);
 useEffect(()=>{if(!open)return;const press=(event:PointerEvent)=>{if(!box.current?.contains(event.target as Node))setOpen(false)},key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};document.addEventListener('pointerdown',press);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',press);document.removeEventListener('keydown',key)}},[open]);
 const newest=Math.max(0,...(told?.events||[]).map(event=>event.id as number));
 async function toggle(){if(!open){pick('now');if(told?.unread){setTold({...told,unread:0});api('alerts.seen',{id:newest}).catch(()=>{})}}setOpen(!open)}
 function pick(which:View){setView(which);setLater('');setSure(false);setFailed('');setOther(null);load(which).catch(problem=>setFailed(problem.message))}
 async function change(what:string,item='',more:Row={}){setFailed('');setLater('');try{if(item==='n:signs'&&what==='clear')await api('signs.seen');else await api('alerts.do',{what,item,...more});await Promise.all([look(),load(view)])}catch(problem){setFailed((problem as Error).message)}}
 const to=(code:string,rest?:Record<string,string>)=>{setOpen(false);setToasts([]);go(code,rest)},see=(event:Row)=>{const kind=event.kind;if(kind==='query')return ()=>to('QUERIES',{number:event.number});const may=can(keyOf(kind)+'.view');return may?()=>to(DOCUMENTS[kind].code,{number:event.number}):undefined};
 const now:Record<string,number>={...told?.now,signs:signs.unread},hidden=(key:string)=>told?.hidden.find(one=>one.item===key&&(one.snoozed||one.count>=now[key])),ORDER=['signs','branches','expired','expiring','short','discounts'];
 const todo=told?ORDER.filter(key=>now[key]&&!hidden(key)):[],aside=told?ORDER.filter(key=>now[key]&&hidden(key)&&!!hidden(key)!.snoozed===(view==='snoozed')):[],count=(told?.unread||0)+todo.length;
 const line=(event:Row)=>{if(event.sign)return <button type="button" onClick={()=>to('USER_LOG')}><b>{event.what}</b><small>{[event.name||'Not signed in',event.ip==='127.0.0.1'?'This computer':event.ip,clock(event.last)].join(' · ')}</small></button>;const run=see(event),inside=<><b>{wordsOf(event)}</b><small>{[site(event.site),event.partyName,event.amount&&`${amount(event.amount)} ${event.currency}`,event.user,clock(event.time)].filter(Boolean).join(' · ')}</small></>;return run?<button type="button" onClick={run}>{inside}</button>:<div className="ta-line">{inside}</div>};
 const act=(label:string,run:()=>void,about:string,more:Row={})=><button type="button" className="ta-act" aria-label={`${label}: ${about}`} onClick={run} {...more}>{label}</button>;
 const doing=(item:string,about:string,event?:Row)=><div className="ta-acts">{view==='now'?<>{event&&act(event.mark==='kept'?'Kept':'Keep',()=>change(event.mark==='kept'?'unkeep':'keep',item),about,{'aria-pressed':event.mark==='kept'})}{act('Snooze',()=>setLater(later===item?'':item),about,{'aria-expanded':later===item})}{act('Clear',()=>change('clear',item,event?{}:{count:now[item.slice(2)]}),about)}{event&&act('Delete',()=>change('delete',item),about)}</>:<>{act('Bring back',()=>change('restore',item),about)}{event&&act('Delete',()=>change('delete',item),about)}</>}
  {later===item&&<div className="ta-later" role="group" aria-label="Snooze until">{LATER.map(([label,when])=><button type="button" key={label} onClick={()=>change('snooze',item,{until:Math.floor(when())})}>{label}</button>)}</div>}</div>;
 const until=(time:number)=><small className="ta-until">Comes back {clock(time)}</small>;
 const rows=view==='now'?told?.events:other?.events,due=view==='now'?todo:aside;
 return <div ref={box} className="ta"><button type="button" className="tote-profile-icon" aria-label={count?`Alerts: ${count}`:'Alerts'} aria-expanded={open} title="Alerts" onClick={toggle}><Bell size={20}/>{count>0&&<b className="ta-count">{count>99?'99+':count}</b>}</button>
  {open&&<div className="ta-panel" role="dialog" aria-label="Alerts"><header><h2>Alerts</h2><button type="button" className="ta-shut" aria-label="Close" onClick={()=>setOpen(false)}><X size={16}/></button></header>
   <div className="ta-views" role="group" aria-label="Show">{VIEWS.map(([key,label])=><button type="button" key={key} aria-pressed={view===key} onClick={()=>pick(key)}>{label}{key==='snoozed'&&!!told&&told.snoozed+told.hidden.filter(one=>one.snoozed).length>0&&` (${told.snoozed+told.hidden.filter(one=>one.snoozed).length})`}</button>)}</div>
   {failed&&<p role="alert" className="ta-bad">{failed}</p>}
   {view==='settings'?<Settings/>:<>{due.length>0&&<section><h3>Needs attention</h3>{due.map(key=>{const said=need(key,now[key],told!.days);return <div className="ta-item" key={key}><button type="button" onClick={()=>to(PLACE[key])}><b>{said}</b>{view==='snoozed'&&until(hidden(key)!.until)}</button>{doing('n:'+key,said)}</div>})}</section>}
    <section><h3>{view==='now'?'What happened':view==='snoozed'?'Snoozed until later':'Cleared'}</h3>{rows?.length?rows.map(event=><div className="ta-item" key={event.id}>{line(event)}{view==='snoozed'&&until(event.until)}{doing('e'+event.id,wordsOf(event),event)}</div>):<p>{rows?view==='now'?'Nothing new.':'Nothing here.':'Loading'}</p>}</section>
    {view==='now'&&(todo.length>0||!!told?.events.some(event=>event.mark!=='kept'))&&<footer><button type="button" className="sx-pill" onClick={async()=>{if(todo.includes('signs'))await api('signs.seen').catch(()=>{});await change('clearAll','',{to:newest,counts:Object.fromEntries(todo.filter(key=>key!=='signs').map(key=>[key,now[key]]))})}}>Clear all</button><small>What you keep or snooze stays.</small></footer>}
    {view==='cleared'&&!!rows?.length&&<footer><button type="button" className="sx-pill" onClick={()=>{if(sure){setSure(false);change('deleteAll')}else setSure(true)}}>{sure?'Yes, delete them all':'Delete all'}</button><small>{sure?'They cannot be brought back. The activity report still has them.':'Only from your own alerts.'}</small></footer>}</>}</div>}
  {toasts.length>0&&<div className="ta-toasts" role="status">{toasts.map(event=><div key={event.id}>{line(event)}<button type="button" className="ta-shut" aria-label="Close" onClick={()=>setToasts(all=>all.filter(one=>one!==event))}><X size={14}/></button></div>)}</div>}</div>
}
