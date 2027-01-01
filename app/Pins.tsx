// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import standard from '../lib/pins.json';
import {api,useSession} from './api';
import {linksOf,useMenu} from './menu';
import {ArrowLeft,ArrowRight,ShapeIcon,X} from './ToteIcons';

/** The picture of a function. What is not here has the picture of a document. */
const LOOKS:Record<string,string>={OVERVIEW:'chart',BOARD:'chart',USERS:'users',QUOTES:'pencil',ORDERS:'basket',DELIVERIES:'box',RETURNS:'reset',DISCOUNTS:'pencil',PAYMENTS:'wallet',SUPPLIER_PAYMENTS:'exit',BANK_RECEIPTS:'download',BANK_PAYMENTS:'exit',EXPENSES:'wallet',REQUESTS:'pencil',PURCHASE_ORDERS:'basket',RECEIPTS:'box',STOCK:'layers',STOCK_TRANSFERS:'share',STOCK_COUNTS:'tick',MOVEMENTS:'rows',EXPIRY:'calendar',MINIMUM:'alert',SPEED:'growth',ITEM_LIST:'rows',PRICE_LISTS:'spreadsheet',CUSTOMER_HUB:'users',CUSTOMERS:'users',SUPPLIERS:'building',JOURNAL:'pencil',ACCOUNT_INQUIRY:'magnifying_glass',BALANCES:'columns',AGED_CUSTOMERS:'alarm',AGED_SUPPLIERS:'alarm',CASH_REGISTERS:'wallet',MAP:'map'};
/** The functions pinned to the home page: those of the role, until someone arranges their own. Only what they may open is there. */
export default function Pins(){
 const {boot,go}=useSession(),links=linksOf(useMenu()),[own,setOwn]=useState<string[]|null>(Array.isArray(boot.prefs?.pins)?boot.prefs.pins as string[]:null),[edit,setEdit]=useState(false);
 const byCode=new Map(links.map(item=>[item.code!,item.label])),codes=(own||(standard as Record<string,string[]>)[boot.user!.role]||[]).filter(code=>byCode.has(code)),rest=links.filter(item=>!codes.includes(item.code!));
 const keep=(next:string[]|null)=>{setOwn(next);if(boot.prefs)boot.prefs.pins=next;api('prefs.save',{key:'pins',value:next}).catch(()=>{})},shift=(at:number,by:number)=>{const next=[...codes];[next[at],next[at+by]]=[next[at+by],next[at]];keep(next)};
 if(!links.length)return null;
 return <section className="pn" aria-label="Pinned"><header><h2><ShapeIcon name="pushpin" size={16}/>Pinned</h2><div>{edit&&<button type="button" className="sx-pill" disabled={!own} onClick={()=>keep(null)}>Back to standard</button>}<button type="button" className={'sx-pill'+(edit?' cw-main':'')} onClick={()=>setEdit(!edit)}>{edit?'Done':'Change pins'}</button></div></header>
  {codes.length?<div className="pn-all">{codes.map((code,at)=>{const label=byCode.get(code)!,inside=<><i><ShapeIcon name={LOOKS[code]||'document'} size={20}/></i><b>{label}</b></>;
   return edit?<div key={code} className="pn-one">{inside}<span><button type="button" aria-label={`Move ${label} earlier`} title="Earlier" disabled={!at} onClick={()=>shift(at,-1)}><ArrowLeft size={14}/></button><button type="button" aria-label={`Move ${label} later`} title="Later" disabled={at===codes.length-1} onClick={()=>shift(at,1)}><ArrowRight size={14}/></button><button type="button" aria-label={`Unpin ${label}`} title="Unpin" onClick={()=>keep(codes.filter(one=>one!==code))}><X size={14}/></button></span></div>:<button type="button" key={code} className="pn-one" onClick={()=>go(code)}>{inside}</button>})}</div>:<p className="cw-note">Nothing is pinned. Press Change pins to add a function.</p>}
  {edit&&<label className="pn-add"><span>Pin a function</span><select aria-label="Pin a function" value="" disabled={!rest.length} onChange={event=>{if(event.target.value)keep([...codes,event.target.value])}}><option value="">Choose</option>{rest.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label>}
 </section>
}
