// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState,type ReactNode} from 'react';
import {roleOf,api,useLoad,useSession} from './api';
import {change,DayColumns,said,useTip} from './charts';
import Flow from './Flow';
import {Best,Customers,Sales30,type Tools,Vat} from './HomeCards';
import Legal from './Legal';
import {crumbsOf,useMenu} from './menu';
import {Currency,useMoney} from './Money';
import {Part} from './Moves';
import {useViews} from './Overview';
import {Packed} from './Packed';
import Rates from './Rates';
import {Message,Page} from './parts';
import {DebtTable,ExpiryTable,MinimumTable} from './Follow';
import {Card,type Dim,Drill,type Look} from './sales';
import {ArrowDown,ArrowUp,X} from './ToteIcons';
import './home.css';

type Row=Record<string,any>;
const plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
type Cards={order?:string[];hidden?:string[]};
type Part=[key:string,title:string,wide:boolean,draw:(at:Tools)=>ReactNode];
/** The figures of the day and the work that waits at each stage: a tab of Executive, for who owns the business. */
export default function Home(){
 const {boot,can,go,picked,refresh}=useSession(),menu=useMenu(),{data,error,load}=useLoad<Row>('home'),money=useMoney(),[tip,tell]=useTip(),[cards,setCards]=useState<Cards>(boot.prefs?.cards||{}),[custom,setCustom]=useState(false),[held,setHeld]=useState(''),[look,setLook]=useState<Look|null>(null),[again,setAgain]=useState(0),waits=useLoad<{counts:Record<string,number>}>('waiting',{list:'',at:picked.join()}),views=useViews('TODAY');
 const codes=new Set(menu.flatMap(area=>area.groups.flatMap(group=>group.columns.flat())).flatMap(item=>item.children||[item]).map(item=>item.code!)),open=(code:string,rest?:Record<string,string>)=>codes.has(code)?()=>go(code,rest):undefined;
 const tile=(label:string,value:string,note:ReactNode,run?:()=>void,bad?:boolean)=>{const inside=<><span>{label}</span><b title={`${money.show(value)} ${money.code}`}>{money.show(value)}</b><small className={bad?'cw-low':undefined}>{note||money.code}</small></>;return run?<button type="button" key={label} className="ho-tile" onClick={run}>{inside}</button>:<div key={label} className="ho-tile">{inside}</div>};
 const sales=data?.sales,moved=sales?change(Number(sales.month),Number(sales.before)):null,tiles:ReactNode[]=[];
 if(sales)tiles.push(tile('Sales today',sales.today,plural(sales.count,'invoice','invoices'),open('DAILY')),tile('Sales this month',sales.month,moved===null?'Nothing in the same days last month':`${said(moved)} on the same days last month`,open('CEO')||open('INVOICE_LIST'),moved!==null&&moved<0));
 if(data?.receivable)tiles.push(tile('Customers owe',data.receivable.total,Number(data.receivable.overdue)>0?`${money.show(data.receivable.overdue)} overdue`:'Nothing overdue',open('AGED_CUSTOMERS'),Number(data.receivable.overdue)>0));
 if(data?.payable)tiles.push(tile('We owe suppliers',data.payable.total,Number(data.payable.overdue)>0?`${money.show(data.payable.overdue)} overdue`:'Nothing overdue',open('AGED_SUPPLIERS'),Number(data.payable.overdue)>0));
 if(data?.money){tiles.push(tile('In the bank',data.money.bank,'From the posted journals',open('ACCOUNT_INQUIRY',{account:boot.company!.bankAccount})));if(data.money.pos)tiles.push(tile('POS machines',data.money.pos,'From the posted journals',open('ACCOUNT_INQUIRY',{account:boot.company!.posAccount})));if(data.money.cash)tiles.push(tile('Cash',data.money.cash,'From the posted journals',open('CASHIERS')||open('ACCOUNT_INQUIRY',{account:boot.company!.cashAccount})))}
 const days=data?Array.from({length:30},(_,at)=>{const date=new Date(data.date+'T12:00');date.setDate(date.getDate()-29+at);return date.toLocaleDateString('sv-SE')}):[],found=new Map<string,number>((sales?.days||[]).map((one:Row)=>[one.date,Number(one.net)/money.rate]));
 const figures=can('invoices.view')||can('ceo.view')||can('margins.view');
 // The parts of the page. Everyone puts them where they want them; only what someone may see is there
 const parts:Part[]=[['flow','Work in progress',true,at=><Card title="Work in progress" {...at}><Flow counts={waits.data?.counts||{}} todo={data?.todo||[]} now={data?.now} days={data?.days}/></Card>]];
 const follow=(key:string,title:string,table:ReactNode)=>parts.push([key,title,true,at=><Card title={title} tools={at.tools} wide>{table}</Card>]);
 if(can('stock.view')){follow('expiry','Expiry dates',<ExpiryTable/>);follow('low','Minimum stock',<MinimumTable/>)}if(can('credit.view')){follow('owed','Customers who owe',<DebtTable by="customer"/>);follow('bills','Bills to pay',<DebtTable by="supplier"/>)}
 if(figures)parts.push(['sales','Sales',true,at=><Sales30 {...at}/>]);
 if(figures)for(const [dim,title] of [['region','Sales by region'],['brand','Sales by brand'],['category','Sales by category'],['customer','Top customers'],['item','Top products']] as [Dim,string][])parts.push([dim,title,false,at=><Best dim={dim} title={title} {...at}/>]);
 if(can('customers.view'))parts.push(['customers','Customers',false,at=><Customers {...at}/>]);if(can('entries.view'))parts.push(['tax','Tax',false,at=><Vat {...at}/>]);
 if(sales)parts.push(['days','Sales of the last 30 days',true,at=><Card title="Sales of the last 30 days" note={`Before tax, less returns, in ${money.code}`} {...at}><DayColumns days={days} values={days.map(one=>found.get(one)||0)} tell={tell}/></Card>]);
 if(data?.rates)parts.push(['rates','Rates of today',false,at=><Rates tools={at.tools} onSaved={load}/>]);
 const known=new Map(parts.map(part=>[part[0],part])),order=[...(cards.order||[]).filter(key=>known.has(key)),...parts.map(part=>part[0]).filter(key=>!cards.order?.includes(key))],shown=order.filter(key=>!cards.hidden?.includes(key)),away=order.filter(key=>cards.hidden?.includes(key));
 const keepCards=(next:Cards)=>{setCards(next);if(boot.prefs)boot.prefs.cards=next;api('prefs.save',{key:'cards',value:next}).catch(()=>{})},move=(key:string,onto:string)=>{if(key===onto||!onto)return;const next=order.filter(one=>one!==key),was=order.indexOf(key),at=next.indexOf(onto);next.splice(at+(was<=at?1:0),0,key);keepCards({...cards,order:next})};
 const tools=(key:string,title:string,at:number)=><div className="da-tools"><button type="button" aria-label={`Move ${title} earlier`} title="Earlier" disabled={!at} onClick={()=>move(key,shown[at-1])}><ArrowUp size={14}/></button><button type="button" aria-label={`Move ${title} later`} title="Later" disabled={at===shown.length-1} onClick={()=>move(key,shown[at+1])}><ArrowDown size={14}/></button><button type="button" aria-label={`Remove ${title}`} title="Remove" onClick={()=>keepCards({...cards,order,hidden:[...(cards.hidden||[]),key]})}><X size={14}/></button></div>;
 return <Page crumbs={crumbsOf('TODAY')} title="Executive" views={views} closes error={error||waits.error} buttons={codes.size?[{label:custom?'Done':'Customise',main:custom,run:()=>setCustom(!custom)}]:[]} rail={{Refresh:()=>{load();waits.load();refresh();setAgain(again+1)}}}><div className="ho">
  <div className="ho-top"><p>{`${new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}. ${boot.user!.name}, ${roleOf(boot.user!,boot.owner)}.`}</p>{tiles.length>0&&<Currency/>}</div>
  {!codes.size&&<Message>You have no access yet. Ask an administrator.</Message>}
  {custom&&<div className="ho-card da-add"><header><h2>Customise your home page</h2><button type="button" className="sx-pill" onClick={()=>keepCards({})}>Back to standard</button></header><p className="cw-note">Drag a part to its place, or use its arrows. Only you see this arrangement.</p>{away.length>0&&<div className="cw-row">{away.map(key=><button type="button" className="sx-pill" key={key} onClick={()=>keepCards({...cards,hidden:cards.hidden!.filter(one=>one!==key)})}>{`Add ${known.get(key)![1]}`}</button>)}</div>}</div>}
  {tiles.length>0&&<div className="ho-tiles">{tiles}</div>}
  {data&&codes.size>0&&<Packed className="ho-cards ho-home" off={custom} key={again}>{shown.map((key,at)=>{const [,title,wide,draw]=known.get(key)!;return <div key={key} className={wide?'ho-wide':undefined} draggable={custom} onDragStart={custom?()=>setHeld(key):undefined} onDragOver={custom?event=>event.preventDefault():undefined} onDrop={custom?event=>{event.preventDefault();if(held)move(held,key);setHeld('')}:undefined}><Part at={at}>{draw({tell,onOpen:setLook,...(custom?{tools:tools(key,title,at)}:{})})}</Part></div>})}</Packed>}
  <Legal/>{look&&<Drill look={look} tell={tell} onClose={()=>setLook(null)}/>}
 </div>{tip}</Page>
}
