// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {amount,day,saveCsv,useLoad,useSession} from './api';
import {DOCUMENTS,statusOf} from './Documents';
import {CashCustomerTable} from './Follow';
import Legal from './Legal';
import {linksOf,useMenu} from './menu';
import {Message,Page,Table} from './parts';
import Pins from './Pins';
import {ChevronLeft,ChevronRight} from './ToteIcons';
import WorkIcon from './WorkIcons';
import './manager.css';

type Row=Record<string,any>;
type Waiting={counts:Record<string,number>;documents:Row[]};
/** The lists beside the home page: their name, the function their documents open in, and what is said when nothing waits. */
const CASH='cash',LISTS:[string,string,string,string][]=[[CASH,'Cash customer','CASH_CUSTOMER',''],['billing','Deliveries not invoiced','DELIVERIES','Every delivery is invoiced.'],['arriving','Purchase orders to receive','PURCHASE_ORDERS','Every purchase order is received.'],['posting','Invoices not posted','INVOICES','Every invoice is posted.'],['requests','Requests not ordered yet','REQUESTS','Every request is ordered.'],['returns','Returns not credited','RETURNS','Every return is credited.'],['discounts','Sales discount','INVOICES','No discount waits for approval.'],['transfers','Transfers to send','STOCK_TRANSFERS','Nothing waits to be sent to another branch.'],['orders','All pending sales orders','ORDERS','Every order is delivered.'],['validate','Deliveries to validate','DELIVERIES','Every delivery is validated.'],['payments','Payments not posted','PAYMENTS','Every payment is posted.'],['bills','Receipts not invoiced','RECEIPTS','Every receipt is invoiced.']];
/** The everyday work by area, in its order: its name, its function, and the list that waits there. */
const WORK:[string,string,[string,string,string?,string?][]][]=[
 ['Accounts transactions','money',[['Journal entry','JOURNAL'],['Payment','SUPPLIER_PAYMENTS'],['Receipt','PAYMENTS','payments','to post'],['Account inquiry','ACCOUNT_INQUIRY'],['Account balance','BALANCES']]],
 ['Sales transactions','sales',[['Sales quote','QUOTES'],['Sales order','ORDERS','orders','to deliver'],['Sales deliveries','DELIVERIES','billing','to invoice'],['Sales invoices','INVOICES','posting','to post'],['Sales return','RETURNS','returns','to credit']]],
 ['Purchasing transactions','buying',[['Purchase request','REQUESTS','requests','to order'],['Purchase order','PURCHASE_ORDERS','arriving','to receive'],['Purchase receipt','RECEIPTS','bills','to invoice'],['Purchase return','PURCHASE_RETURNS']]]];
/** The lists and reports beside it, in their order. */
const REPORTS:[string,string][][]=[[['Entries','ENTRY_INQUIRY'],['Income statement','PROFIT'],['Balance sheet','BALANCE_SHEET']],[['Stock transactions','MOVEMENTS'],['Delivery list','DELIVERY_LIST'],['List of invoices','INVOICE_LIST'],['List of returns','RETURN_LIST'],['Order lines','ORDER_LINES'],['Return lines','RETURN_LINES'],['Cashier report','CASHIERS'],['Sales per category','CEO'],['Purchase order list','PURCHASE_ORDER_LINES'],['Order inquiry','ORDER_LIST'],['Purchase order','PURCHASE_ORDER_LIST']]];
const LEAST=170,MOST=360,kept=():{width:number;shut:boolean}=>{try{const {width,shut}=JSON.parse(localStorage.getItem('tote-home')||'{}');return {width:Math.max(LEAST,Math.min(MOST,Number(width)||250)),shut:shut===true}}catch{return {width:250,shut:false}}};
/** The pages of the home page at the left, with how much waits in each. It can be made wider or put away; on a phone it is a row at the top. */
function Pages({page,counts}:{page:string;counts?:Record<string,number>}){
 const {go}=useSession(),[look,setLook]=useState(kept),from=useRef<{x:number;width:number}|null>(null),list=useRef<HTMLDivElement>(null),keep=(next:typeof look)=>{setLook(next);try{localStorage.setItem('tote-home',JSON.stringify(next))}catch{}},wide=(width:number)=>({...look,width:Math.max(LEAST,Math.min(MOST,width))});
 useEffect(()=>{const box=list.current!,see=()=>{const now=box.querySelector<HTMLElement>('[aria-current]');if(now&&box.scrollWidth>box.clientWidth)box.scrollLeft=now.offsetLeft-16},size=new ResizeObserver(see);see();size.observe(box);return()=>size.disconnect()},[page,!!counts]);
 const one=(key:string,label:string,count?:number)=><button type="button" key={key} title={label} aria-current={page===key?'page':undefined} onClick={()=>go('HOME',key?{page:key}:{})}><span>{label}</span>{!!count&&<b>{count>999?'999+':count}</b>}</button>;
 return <aside className={'hm'+(look.shut?' hm-shut':'')} style={{'--hm':look.width+'px'} as CSSProperties} aria-label="Home pages"><div className="hm-list" ref={list}>{one('','Manager')}{counts&&LISTS.some(([key])=>key in counts)&&<h2>Waiting for you</h2>}{counts&&LISTS.filter(([key])=>key in counts).map(([key,label])=>one(key,label,counts[key]))}</div>
  <div className="hm-grip" role="separator" aria-orientation="vertical" aria-label="Width of the home pages" aria-valuemin={LEAST} aria-valuemax={MOST} aria-valuenow={look.width} tabIndex={look.shut?-1:0} onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();keep(wide(look.width+(event.key==='ArrowRight'?20:-20)))}}} onPointerDown={event=>{if((event.target as Element).closest('button')||look.shut)return;from.current={x:event.clientX,width:look.width};event.currentTarget.setPointerCapture(event.pointerId)}} onPointerMove={event=>{if(from.current)setLook(wide(from.current.width+event.clientX-from.current.x))}} onPointerUp={()=>{if(from.current){from.current=null;keep(look)}}} onPointerCancel={()=>{from.current=null}}>
   <button type="button" aria-label={look.shut?'Show the home pages':'Hide the home pages'} title={look.shut?'Show':'Hide'} aria-expanded={!look.shut} onClick={()=>keep({...look,shut:!look.shut})}>{look.shut?<ChevronRight size={12}/>:<ChevronLeft size={12}/>}</button></div></aside>
}
/** The first page: the everyday work as pictures, and the lists and reports beside them. Everyone sees only what they have access to. */
export default function Manager(){
 const {boot,go,params,picked}=useSession(),links=linksOf(useMenu()),names=new Map(links.map(item=>[item.code!,item.label])),asked=params.get('page')||'',list=LISTS.find(([key])=>key===asked),{data,error,load}=useLoad<Waiting>('waiting',{list:list&&asked!==CASH?asked:'',at:picked.join()}),page=list?asked:'',held=useRef<Record<string,number>>(undefined),[again,setAgain]=useState(0);if(data)held.current=data.counts;const sidebar=<Pages page={page} counts={held.current}/>;
 if(page===CASH)return <Page title="Cash customer" sidebar={sidebar} error={error} rail={{Refresh:()=>{load();setAgain(again+1)}}}><div className="ho"><CashCustomerTable key={again}/></div></Page>;
 if(list){
  const rows=data?.documents||[],count=data?.counts[page]||0,waits=(row:Row)=>Math.max(0,Math.round((Date.parse(new Date().toLocaleDateString('sv-SE'))-Date.parse(row.date))/864e5)),site=(code:string)=>boot.sites!.find(one=>one.code===code)?.name||code,worth=(row:Row)=>{const value=row.total??row.amount;return value===undefined?'':amount(value)},priced=rows.length?rows.some(row=>worth(row)):['arriving','posting','discounts','orders','payments'].includes(page),file=()=>saveCsv(list[1],[['Number','Date','Days','BP','Company name','Branch','Status','Amount','Currency'],...rows.map(row=>[row.number,day(row.date),String(waits(row)),row.party||'',row.partyName||'',site(row.site),statusOf(row),worth(row),row.currency||''])]);
  return <Page title={list[1]} sidebar={sidebar} error={error} rail={{Refresh:load,Export:rows.length>0&&file}}>{data&&<>{count>rows.length&&<Message>{`The oldest ${rows.length} of ${count}.`}</Message>}<Table label={list[1]} rows={rows} empty={list[3]} columns={[{label:'Number',show:row=>names.has(DOCUMENTS[row.kind].code)?<button type="button" onClick={()=>go(DOCUMENTS[row.kind].code,{number:row.number})}>{row.number}</button>:row.number},{label:'Date',show:row=>day(row.date)},{label:'Days',right:true,show:row=>String(waits(row))},{label:'BP',show:row=>row.party},{label:'Company name',show:row=>row.partyName},{label:'Branch',show:row=>site(row.site)},{label:'Status',show:statusOf},...(priced?[{label:'Amount',right:true,show:worth},{label:'Currency',show:(row:Row)=>row.currency}]:[])]}/></>}</Page>
 }
 const work=WORK.map(([title,look,all])=>[title,look,all.filter(([,code])=>names.has(code))] as const).filter(([,,all])=>all.length),reports=REPORTS.map(all=>all.filter(([,code])=>names.has(code))).filter(all=>all.length);
 return <Page title="Manager" sidebar={sidebar} error={error} rail={{Refresh:load}}><div className="mg">{!links.length&&<Message>You have no access yet. Ask an administrator.</Message>}
  <Pins/>
  <div className="mg-in"><div className="mg-work">{work.map(([title,look,all])=><section key={title} className={'mg-area mg-'+look}><h2>{title}</h2><div>{all.map(([label,code,key,does])=>{const count=key&&data?.counts[key];return <button type="button" key={code} onClick={()=>go(code)}><WorkIcon code={code}/><span><b>{label}</b>{!!count&&<small>{`${count} ${does}`}</small>}</span></button>})}</div></section>)}</div>
   {reports.length>0&&<nav className="mg-side" aria-label="Lists and reports"><h2>Lists and reports</h2>{reports.map((all,at)=><section key={at}>{all.map(([label,code])=><button type="button" key={code} title={names.get(code)} onClick={()=>go(code)}>{label}</button>)}</section>)}</nav>}</div><Legal/></div></Page>
}
