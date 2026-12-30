// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState,type ReactNode} from 'react';
import {amount,api,day,typed,useLoad,useSave,useSession} from './api';
import {change,COLORS,DayColumns,said,useTip} from './charts';
import Legal from './Legal';
import {useMenu} from './menu';
import {Currency,useMoney} from './Money';
import {Message,Page} from './parts';
import './home.css';

type Row=Record<string,any>;
const plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
/** What waits, in words, and where it is done. */
const TODO:Record<string,[string,string,string]>={'deliveries.create':['order to deliver','orders to deliver','ORDERS'],'deliveries.validate':['delivery to validate','deliveries to validate','DELIVERIES'],'invoices.create':['delivery to invoice','deliveries to invoice','DELIVERIES'],'invoices.post':['invoice to post','invoices to post','INVOICES'],'payments.post':['payment to post','payments to post','PAYMENTS'],'expenses.post':['expense to post','expenses to post','EXPENSES'],'registers.modify':['cash register open','cash registers open','CASH_REGISTERS']};
const Card=({title,wide,action,children}:{title:string;wide?:boolean;action?:ReactNode;children:ReactNode})=><section className={'ho-card'+(wide?' ho-wide':'')}><header><h2>{title}</h2>{action}</header>{children}</section>;
/** The first page: the figures of the day, what waits, and every function. Everyone sees only what they have access to. */
export default function Home(){
 const {boot,can,go,refresh}=useSession(),menu=useMenu(),{data,error,load}=useLoad<Row>('home'),money=useMoney(),[tip,tell]=useTip(),[edit,setEdit]=useState<Record<string,string>|null>(null),[done,setDone]=useState(''),{error:wrong,busy,save}=useSave();
 const codes=new Set(menu.flatMap(area=>area.groups.flatMap(group=>group.columns.flat())).flatMap(item=>item.children||[item]).map(item=>item.code!)),open=(code:string,rest?:Record<string,string>)=>codes.has(code)?()=>go(code,rest):undefined;
 const tile=(label:string,value:string,note:ReactNode,run?:()=>void,bad?:boolean)=>{const inside=<><span>{label}</span><b title={`${money.show(value)} ${money.code}`}>{money.show(value)}</b><small className={bad?'cw-low':undefined}>{note||money.code}</small></>;return run?<button type="button" key={label} className="ho-tile" onClick={run}>{inside}</button>:<div key={label} className="ho-tile">{inside}</div>};
 const sales=data?.sales,now=data?.now,moved=sales?change(Number(sales.month),Number(sales.before)):null,tiles:ReactNode[]=[];
 if(sales)tiles.push(tile('Sales today',sales.today,plural(sales.count,'invoice','invoices'),open('DAILY')),tile('Sales this month',sales.month,moved===null?'Nothing in the same days last month':`${said(moved)} on the same days last month`,open('CEO')||open('INVOICE_LIST'),moved!==null&&moved<0));
 if(data?.receivable)tiles.push(tile('Customers owe',data.receivable.total,Number(data.receivable.overdue)>0?`${money.show(data.receivable.overdue)} overdue`:'Nothing overdue',open('AGED_CUSTOMERS'),Number(data.receivable.overdue)>0));
 if(data?.payable)tiles.push(tile('We owe suppliers',data.payable.total,Number(data.payable.overdue)>0?`${money.show(data.payable.overdue)} overdue`:'Nothing overdue',open('AGED_SUPPLIERS'),Number(data.payable.overdue)>0));
 if(data?.money){tiles.push(tile('In the bank',data.money.bank,'From the posted journals',open('ACCOUNT_INQUIRY')));if(data.money.cash)tiles.push(tile('Cash',data.money.cash,'From the posted journals',open('CASHIERS')||open('ACCOUNT_INQUIRY')))}
 const work:[string,string,boolean][]=data?[...(data.todo as Row[]).map((one):[string,string,boolean]=>[plural(one.count,TODO[one.does][0],TODO[one.does][1]),TODO[one.does][2],false]),...(now.discounts?[[plural(now.discounts,'discount to approve','discounts to approve'),'DISCOUNTS',false] as [string,string,boolean]]:[]),...(now.expired?[[plural(now.expired,'batch has expired','batches have expired'),'EXPIRY',true] as [string,string,boolean]]:[]),...(now.expiring?[[`${plural(now.expiring,'batch expires','batches expire')} within ${data.days} days`,'EXPIRY',false] as [string,string,boolean]]:[]),...(now.short?[[plural(now.short,'item is below its minimum stock','items are below their minimum stock'),'MINIMUM',true] as [string,string,boolean]]:[])]:[];
 const days=data?Array.from({length:30},(_,at)=>{const date=new Date(data.date+'T12:00');date.setDate(date.getDate()-29+at);return date.toLocaleDateString('sv-SE')}):[],found=new Map<string,number>((sales?.days||[]).map((one:Row)=>[one.date,Number(one.net)/money.rate]));
 const top=(rows:Row[],code:string)=>{const most=Math.max(...rows.map(row=>Number(row.net)),0);return rows.length?<div className="ho-bars">{rows.map(row=>{const run=open(code,{number:row.code}),inside=<><span title={row.name}>{row.name}</span><b>{money.show(row.net)}</b><u><s style={{width:percentOf(Number(row.net),most),background:COLORS[0]}}/></u></>;return run?<button type="button" key={row.code} onClick={run}>{inside}</button>:<div key={row.code}>{inside}</div>})}</div>:<p className="cw-note">Nothing was sold this month yet.</p>};
 const may=can('currencies.modify'),rates=boot.rates||[],keep=()=>save(async()=>{for(const [currency,rate] of Object.entries(edit!))if(typed(rate)&&Number(typed(rate))!==Number(rates.find(one=>one.code===currency)?.rate||0))await api('rates.today',{currency,rate:typed(rate)});await refresh();setEdit(null);setDone('The rates of today are saved')});
 const areas=menu.map(area=>({area,own:area.groups.flatMap(group=>group.columns.flat()).flatMap(item=>item.children||[item])})).filter(one=>one.own.length);
 return <Page title={boot.company!.name} error={error||wrong} notice={done||undefined} rail={{Refresh:()=>{setDone('');load();refresh()}}}><div className="ho">
  <div className="ho-top"><p>{`${new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}. ${boot.user!.name}, ${boot.user!.role}.`}</p>{tiles.length>0&&<Currency/>}</div>
  {!areas.length&&<Message>You have no access yet. Ask an administrator.</Message>}
  {tiles.length>0&&<div className="ho-tiles">{tiles}</div>}
  {data&&areas.length>0&&<div className="ho-cards">
   {sales&&<Card title="Sales of the last 30 days" wide action={<small>{`Before tax, less returns, in ${money.code}`}</small>}><DayColumns days={days} values={days.map(one=>found.get(one)||0)} tell={tell}/></Card>}
   <Card title="To do">{work.length?<ul className="ho-list">{work.map(([label,code,bad])=>{const run=open(code);return <li key={label}>{run?<button type="button" className={bad?'cw-low':undefined} onClick={run}>{label}</button>:<span>{label}</span>}</li>})}</ul>:<p className="cw-note">Nothing waits for you.</p>}</Card>
   {sales&&<Card title="Best products this month">{top(sales.products,'PRODUCTS')}</Card>}
   {sales&&<Card title="Best customers this month">{top(sales.customers,'CUSTOMER_HUB')}</Card>}
   {data.rates&&<Card title="Rates of today" action={may&&rates.length>0&&!edit?<button type="button" className="sx-pill" onClick={()=>{setDone('');setEdit(Object.fromEntries(rates.map(one=>[one.code,amount(one.rate,0)])))}}>Change</button>:undefined}>{rates.length?<><div className="ho-rates">{rates.map(one=><div key={one.code}><span title={one.name}>{`1 ${one.code} =`}</span>{edit?<input inputMode="decimal" aria-label={`${boot.company!.currency} for 1 ${one.code}`} value={edit[one.code]} onChange={event=>setEdit({...edit,[one.code]:event.target.value})}/>:<b>{one.rate?amount(one.rate):'No rate'}</b>}<span>{boot.company!.currency}</span>{!edit&&one.from&&<small>{`Since ${day(one.from)}`}</small>}</div>)}</div>{edit&&<div className="cw-row"><button type="button" className="sx-pill cw-main" disabled={busy} onClick={keep}>Save for today</button><button type="button" className="sx-pill" onClick={()=>setEdit(null)}>Cancel</button></div>}</>:<p className="cw-note">No other currency is set up. {open('CURRENCIES')&&<button type="button" className="sx-pill" onClick={open('CURRENCIES')}>Conversion rates</button>}</p>}</Card>}
  </div>}
  {areas.length>0&&<h2 className="ho-title">Functions</h2>}
  <div className="cw-home">{areas.map(({area,own})=><section className="sf-section" key={area.id}><header className="sf-head"><h2 title={area.label}>{area.label}</h2></header>{own.map(item=><button type="button" key={item.id} onClick={()=>go(item.code!)}>{item.label}</button>)}</section>)}</div>
  <Legal/>
 </div>{tip}</Page>
}
const percentOf=(value:number,most:number)=>most>0?`${Math.max(1,value/most*100)}%`:'0%';
