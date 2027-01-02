// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useSession} from './api';
import {linksOf,useMenu} from './menu';
import {Check} from './ToteIcons';
import WorkIcon from './WorkIcons';
import './flow.css';

type Stage={name:string;does:string;code:string;count:number;run:()=>void;bad?:boolean};
/** The work that is not finished, by the stage where it waits: selling, buying, stock and money. A press opens what waits there. Everyone sees only the stages they have access to. */
export default function Flow({counts,todo,now,days}:{/** How much waits in each list of the home page. */counts:Record<string,number>;todo:{does:string;count:number}[];/** What expires and runs short. */now?:{expired?:number;expiring?:number;short?:number};/** How long before its date a batch counts as expiring. */days?:number}){
 const {go,can}=useSession(),codes=new Set(linksOf(useMenu()).map(item=>item.code)),lists=(all:[string,string,string,string][]):Stage[]=>all.filter(([,,,key])=>key in counts).map(([name,does,code,key])=>({name,does,code,count:counts[key],run:()=>go('HOME',{page:key})}));
 const screen=(name:string,does:string,code:string,may:boolean,count=0,bad=false):Stage[]=>may&&codes.has(code)?[{name,does,code,count,bad,run:()=>go(code)}]:[],left=(does:string)=>todo.find(one=>one.does===does)?.count;
 const lanes:[string,Stage[]][]=[
  ['Sales',lists([['Orders','to deliver','ORDERS','orders'],['Deliveries','to validate','DELIVERIES','validate'],['Deliveries','to invoice','DELIVERIES','billing'],['Discounts','to approve','DISCOUNTS','discounts'],['Invoices','to post','INVOICES','posting'],['Payments','to post','PAYMENTS','payments'],['Returns','to credit','RETURNS','returns']])],
  ['Purchasing',lists([['Requests','to order','REQUESTS','requests'],['Purchase orders','to receive','PURCHASE_ORDERS','arriving'],['Receipts','to invoice','RECEIPTS','bills']])],
  ['Stock',[...lists([['Transfers','to send','STOCK_TRANSFERS','transfers']]),...screen('Minimum stock','to reorder','MINIMUM',can('stock.view'),now?.short,true),...screen('Expiry',`within ${days||30} days`,'EXPIRY',can('stock.view'),now?.expiring),...screen('Expired','to take out','EXPIRY',can('stock.view'),now?.expired,true)]],
  ['Money',[...screen('Expenses','to post','EXPENSES',can('expenses.post'),left('expenses.post')),...screen('Cash registers','open','CASH_REGISTERS',can('registers.modify'),left('registers.modify'))]]];
 const seen=lanes.filter(([,stages])=>stages.length);
 if(!seen.length)return <p className="cw-note">No work waits for you.</p>;
 return <div className="fl">{seen.map(([name,stages])=>{const waits=stages.reduce((sum,one)=>sum+one.count,0);return <section key={name} className="fl-lane" aria-label={name}><h3>{name}<small>{waits?`${waits} waiting`:'Nothing waits'}</small></h3>
  <div>{stages.map(one=><button type="button" key={one.name+one.does} className={'fl-step'+(one.count?one.bad?' fl-bad':' fl-on':'')} onClick={one.run}><WorkIcon code={one.code} size={26}/><span>{`${one.name} ${one.does}`}</span>{one.count?<b>{one.count}</b>:<Check size={16} role="img" aria-hidden={undefined} aria-label="None"/>}</button>)}</div></section>})}</div>
}
