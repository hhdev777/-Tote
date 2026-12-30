// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useSession} from './api';
import {linksOf,useMenu} from './menu';
import {Lock,ShapeIcon} from './ToteIcons';
import './flow.css';

// The work of the company as a map: where each step stands, what it opens, and what comes after it
const W=1142,H=794;
const PANELS:[string,number,number,number,number][]=[['Suppliers',0,0,806,144],['Customers',0,162,806,470],['Stock',0,648,806,146],['Company',826,0,316,360],['Banking',826,378,316,416]];
const STEPS:[string,string,string,number,number][]=[
 ['Order goods','PURCHASE_ORDERS','basket',60,60],['Receive goods','RECEIPTS','box',283,60],['Enter bills','PURCHASE_INVOICES','document',400,60],['Pay bills','SUPPLIER_PAYMENTS','wallet',626,60],['Tax rates','TAXES','columns',736,60],
 ['Take money for several orders','BANK_RECEIPTS','rows',626,222],['Create quotes','QUOTES','pencil',60,384],['Take orders','ORDERS','basket',170,384],['Deliver goods','DELIVERIES','box',283,384],['Create invoices','INVOICES','document',400,384],['Receive payments','PAYMENTS','wallet',516,384],['Statements','STATEMENT','rows',406,548],['Returns','RETURNS','reset',626,548],['Credit memos','CREDITS','no_edit',736,548],
 ['Stock by product','STOCK','layers',60,710],['Move stock','STOCK_TRANSFERS','share',170,710],['Count stock','STOCK_COUNTS','check',283,710],['Expiry dates','EXPIRY','calendar',400,710],['Minimum stock','MINIMUM','alarm',516,710],
 ['Chart of accounts','ACCOUNTS','spreadsheet',926,96],['Manage users','USERS','users',1040,96],['Products','PRODUCTS','tiles',926,220],['Price lists','PRICE_LISTS','pie',1040,220],
 ['Cash registers','CASH_REGISTERS','wallet',926,476],['Account inquiry','ACCOUNT_INQUIRY','magnifying_glass',1040,476],['Bank payments','BANK_PAYMENTS','exit',926,600],['Cashier report','CASHIERS','chart',1040,600],['Enter expenses','EXPENSES','pencil',926,718],['Journal entry','JOURNAL','spreadsheet',1040,718]];
const LINES=['M84 60 H259','M307 60 H376','M424 60 H602','M84 384 H146','M194 384 H259','M307 384 H376','M424 384 H492','M540 384 H780 V476 H902','M626 280 V384','M406 524 V436','M650 548 H712','M84 710 H146','M194 710 H259'],FAINT=['M283 686 V436','M283 118 V360'];
export default function Flow(){
 const {go}=useSession(),codes=new Set(linksOf(useMenu()).map(item=>item.code));
 const step=([label,code,icon]:[string,string,string,number,number],style?:React.CSSProperties)=>codes.has(code)?<button type="button" key={label} className="fl-step" style={style} onClick={()=>go(code)}><i><ShapeIcon name={icon} size={20}/></i><span>{label}</span></button>:<div key={label} className="fl-step fl-shut" style={style} title="You have no access to this. Ask an administrator."><i><Lock size={16}/></i><span>{label}<em>, no access</em></span></div>;
 const pc=(value:number,of:number)=>value/of*100+'%';
 return <div className="fl"><div className="fl-map"><svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><defs><marker id="fl-end" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" fill="#668494"/></marker></defs>{PANELS.map(([name,x,y,w,h])=><rect key={name} x={x+.5} y={y+12} width={w-1} height={h-13} rx={12} fill="#f7f9fb" stroke="#d5dfe5"/>)}{[...LINES,...FAINT].map((d,at)=><path key={d} d={d} fill="none" stroke="#668494" strokeWidth={1.5} opacity={at<LINES.length?1:.4} markerEnd="url(#fl-end)"/>)}</svg>
   {PANELS.map(([name,x,y,w])=><h3 key={name} style={{left:pc(x+w/2,W),top:pc(y+12,H)}}>{name}</h3>)}{STEPS.map(one=>step(one,{left:pc(one[3],W),top:pc(one[4],H)}))}</div>
  <div className="fl-list">{PANELS.map(([name,x,y,w,h])=><section key={name}><h3>{name}</h3><div>{STEPS.filter(one=>one[3]>=x&&one[3]<x+w&&one[4]>=y&&one[4]<y+h).map(one=>step(one))}</div></section>)}</div></div>
}
