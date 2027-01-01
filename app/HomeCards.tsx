// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {type ReactNode} from 'react';
import {day,quantity,useLoad,useSession} from './api';
import {change,COLORS,full,short} from './charts';
import {Mark,OWN,useColours} from './colours';
import {MapView} from './CustomerMap';
import {linksOf,useMenu} from './menu';
import {useMoney} from './Money';
import {often} from './Rail';
import {useMarks} from './marks';
import {addMonths,Bunches,Card,Delta,type Dim,type Look,Meter,monthStart,moved,nameOf,net,now,num,plural,stretches,stretchText,useFigures} from './sales';

type Row=Record<string,any>;
export type Tools={tools?:ReactNode;wide?:boolean;tell:Parameters<typeof Bunches>[0]['tell'];onOpen:(look:Look)=>void};
export const months30=()=>({from:addMonths(monthStart(now()),-29),to:now()});
const bars=(rows:{key:string;name:string;value:number;note?:ReactNode;/** Region, category or brand: with its colour. */dim?:string;color?:string;run?:()=>void}[],none:string)=>{const top=Math.max(1e-9,...rows.map(row=>row.value));return rows.length?<div className="ho-bars">{rows.map((row,at)=>{const inside=<><span title={row.name}><small>{at+1}</small> {row.dim&&<Mark dim={row.dim} id={row.key}/>}{row.name}</span><b title={full(row.value)}>{short(row.value)} {row.note}</b><Meter part={row.value/top} color={row.color}/></>;return row.run?<button type="button" key={row.key} onClick={row.run}>{inside}</button>:<div key={row.key}>{inside}</div>})}</div>:<p className="cw-note">{none}</p>};
const list=(rows:{label:string;note?:string;bad?:boolean;run?:()=>void}[],none:string)=>rows.length?<ul className="ho-list">{rows.map((row,at)=>{const inside=<>{row.label}{row.note&&<small>{row.note}</small>}</>;return <li key={at}>{row.run?<button type="button" className={row.bad?'cw-low':undefined} onClick={row.run}>{inside}</button>:<span className={row.bad?'cw-low':undefined}>{inside}</span>}</li>})}</ul>:<p className="cw-note">{none}</p>;
const Wait=({error}:{error:string})=><p className="cw-note" role={error?'alert':undefined}>{error||'Loading…'}</p>;

/** Sales in each of the last 30 months. */
export function Sales30({tell,onOpen,...rest}:Tools){
 const money=useMoney(),span=months30(),cut=stretches(span.from,span.to,'month'),{results,error}=useFigures([{...span,course:cut.list}]),total=results?.[0].total,values=total?.course!.map(net)||[];
 return <Card title="Sales" note={`Last 30 months, before tax, in ${money.code}`} {...rest}>{total?<><p className="ho-sum"><b title={full(net(total.now))}>{short(net(total.now))}</b> {plural(total.now.invoices,'invoice','invoices')}{values[17]>0&&<> <Delta value={change(values[29],values[17])}/> this month so far on the same month last year</>}</p><Bunches height={210} names={cut.list.map(one=>stretchText(one,'month'))} longs={cut.list.map(one=>stretchText(one,'month',true))} series={[{key:'',name:'Sales',color:COLORS[0],values}]} tell={tell} onOpen={at=>onOpen({title:`Sales of ${stretchText(cut.list[at],'month',true)}`,...cut.list[at],cfrom:addMonths(cut.list[at].from,-12),cto:addMonths(cut.list[at].to,-12),filters:{},tab:'brand'})}/></>:<Wait error={error}/>}</Card>
}
/** The first five of anything, over the last 30 months. */
export function Best({dim,title,few=5,tell:_,onOpen,...rest}:Tools&{dim:Dim;title:string;few?:number}){
 const color=useColours(),{results,error}=useFigures([{...months30(),by:dim,top:few}]),rows=results?.[0].rows;
 return <Card title={title} note="Last 30 months" {...rest}>{rows?bars(rows.map(row=>({key:row.key,name:nameOf(dim,row),value:net(row.now),dim,color:OWN.includes(dim)?color(dim,row.key):undefined,run:()=>onOpen({title:nameOf(dim,row),...months30(),filters:{[dim]:[row.key]},tab:'time'})})),'Nothing was sold yet.'):<Wait error={error}/>}</Card>
}
export function Customers({tell:_,onOpen:__,...rest}:Tools){
 const {go,can}=useSession(),data=useLoad<{customers:Row[]}>('customers.map'),owing=useLoad<{parties:Row[]}>(can('credit.view')?'aged':null,{by:'customer'}),since=addMonths(now(),-1),all=data.data?.customers;
 return <Card title="Customers" {...rest}>{all?list([{label:plural(all.filter(one=>one.active).length,'active customer','active customers'),run:()=>go('CUSTOMERS')},{label:plural(all.filter(one=>one.first&&one.first>=since).length,'new customer','new customers'),note:'First bought in the last month',run:()=>go('CUSTOMER_HUB')},...(owing.data?[{label:plural(owing.data.parties.filter(one=>num(one.total)>0).length,'customer owes','customers owe'),note:'With invoices not paid',run:()=>go('AGED_CUSTOMERS')}]:[]),{label:plural(all.filter(one=>one.active&&!one.lat).length,'customer','customers')+' without a location',note:'Not on the map yet',run:()=>go('MAP')}],''):<Wait error={data.error}/>}</Card>
}
/** What is owed, by how late it is, and who is the latest. */
export function Owed({by,tell:_,onOpen:__,...rest}:Tools&{by:'customer'|'supplier'}){
 const {go}=useSession(),money=useMoney(),{data,error}=useLoad<{parties:Row[]}>('aged',{by}),mine=by==='customer',sum=(key:string)=>(data?.parties||[]).reduce((n,one)=>n+num(one[key]),0)/money.rate,late=(one:Row)=>(num(one.d30)+num(one.d60)+num(one.d90)+num(one.over))/money.rate;
 return <Card title={mine?'Money owed to you':'Bills to pay'} note={data&&`${short(sum('total'))} ${money.code}`} {...rest}>{data?<>{bars(([['later','Not due yet'],['d30','1 to 30 days late'],['d60','31 to 60 days late'],['d90','61 to 90 days late'],['over','More than 90 days late']] as const).map(([key,name])=>({key,name,value:Math.max(0,sum(key)),run:()=>go(mine?'AGED_CUSTOMERS':'AGED_SUPPLIERS')})),'')}{list([...data.parties].filter(one=>late(one)>0).sort((a,b)=>late(b)-late(a)).slice(0,3).map(one=>({label:one.name||one.party,note:`${short(late(one))} late`,run:()=>go(mine?'CUSTOMER_HUB':'SUPPLIERS',{number:one.party})})),'Nobody is late.')}</>:<Wait error={error}/>}</Card>
}
export function Low({tell:_,onOpen:__,...rest}:Tools){
 const {go}=useSession(),{data,error}=useLoad<Row>('dashboard',{area:'stock',span:'month'});
 return <Card title="Low stock" {...rest}>{data?list((data.low||[]).slice(0,6).map((row:Row)=>({label:row.name,note:`${row.site}: ${quantity(row.quantity)||'0'} of ${quantity(row.minimum)} ${row.unit}`,run:()=>go('MINIMUM')})),'Every item is above its minimum.'):<Wait error={error}/>}</Card>
}
export function Vat({tell:_,onOpen:__,...rest}:Tools){
 const {boot,go}=useSession(),money=useMoney(),{data,error}=useLoad<{balances:Row[]}>('balances'),{taxCollected,taxDeductible}=boot.company!,of=(account:string)=>num(data?.balances.find(row=>row.account===account)?.closing),out=-of(taxCollected),back=of(taxDeductible);
 return <Card title="Tax" note="From the posted journals" {...rest}>{data?<dl className="ho-pairs"><div><dt>Collected on sales</dt><dd>{money.show(String(out))}</dd></div><div><dt>Paid on purchases</dt><dd>{money.show(String(back))}</dd></div><div><dt>{out>=back?'To pay over':'To get back'}</dt><dd><b>{money.show(String(Math.abs(out-back)))}</b></dd></div></dl>:<Wait error={error}/>}<button type="button" className="sx-pill" onClick={()=>go('BALANCES')}>Account balance by currency</button></Card>
}
/** The marked functions and those opened the most. */
export function Shortcuts({tell:_,onOpen:__,...rest}:Tools){
 const {go}=useSession(),links=linksOf(useMenu()),most=often(links),marks=useMarks().shown.filter(item=>!most.some(one=>one.code===item.code)).map(item=>({...item,label:item.own})),part=(title:string,items:typeof links)=>items.length>0&&<><h3 className="ho-sub">{title}</h3><div className="ho-short">{items.map(item=><button type="button" key={item.id} className="sx-pill" onClick={()=>go(item.code!)}>{item.label}</button>)}</div></>;
 return <Card title="Shortcuts" {...rest}>{part('Opened the most',most)}{part('Favorites',marks)}{!most.length&&!marks.length&&<p className="cw-note">What you open often shows here, and what you mark with a star.</p>}</Card>
}
export const MapCard=({tell:_,onOpen:__,tools,wide}:Tools)=>{const {go}=useSession();return <Card title="Customer map" wide={wide} tools={tools||<button type="button" className="sx-pill" onClick={()=>go('MAP')}>Open</button>}><MapView height={460}/></Card>};
export {day,moved};
