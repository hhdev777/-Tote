// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {day,quantity,useLoad,useSession} from './api';
import {Grid,type GridColumn} from './Inquiry';
import {linksOf,useMenu} from './menu';
import {useMoney} from './Money';
import {Choice,Fields,Text} from './parts';
import './follow.css';

type Row=Record<string,any>;
/** A state to watch: how many lines are in it, and with a choice only those. */
type State=[label:string,test:(row:Row)=>boolean];
type Go=[label:string,code:string,rest:(row:Row)=>Record<string,string>];
const num=(value:unknown)=>Number(value||0),figure=(value?:string)=>value&&value!=='0.0000'?quantity(value):'';
/** What to follow, drawn as the results of an inquiry: its numbers, the state to show, and the table. The first column opens the line, and so does its menu. */
function Follow({label,rows,error,states,columns,late,goes,empty}:{label:string;rows?:Row[];error:string;states:State[];columns:GridColumn<Row>[];/** The column that says how bad it is, when it is, and when it is on the good side. */late:[string,(row:Row)=>boolean,((row:Row)=>boolean)?];goes:Go[];empty:string}){
 const {go}=useSession(),codes=new Set(linksOf(useMenu()).map(item=>item.code)),may=goes.filter(one=>codes.has(one[1])),[only,setOnly]=useState('');
 if(!rows)return <p className="cw-note" role={error?'alert':undefined}>{error||'Loading…'}</p>;
 const chosen=states.find(one=>one[0]===only),shown=chosen?rows.filter(chosen[1]):rows,items=(row:Row)=>may.map(([name,code,rest]):[string,()=>void]=>[name,()=>go(code,rest(row))]);
 return <div className="fo" role="group" aria-label={label}><Fields><Choice label="State" width={180} empty="All" options={states.map(([name])=>[name,name])} value={only} onChange={setOnly}/>{states.map(([name,test])=><Text key={name} label={name} number width={150} value={String(rows.filter(test).length)}/>)}</Fields>
  <Grid<Row> key={only} label={label} kind="list bb-follow" columns={columns} rows={shown} total={shown.length} start={10} items={items} empty={empty} cell={(column,row)=>column[0]===late[0]&&late[1](row)?<span className="cw-low">{column[1](row)}</span>:column[0]===late[0]&&late[2]?.(row)?<span className="cw-over">{column[1](row)}</span>:column[1](row)}/></div>
}
/** What has expired and what expires next. */
export function ExpiryTable(){
 const money=useMoney(),{data,error}=useLoad<{batches:Row[]}>('stock.expiry',{days:'120'});
 return <Follow label="Expiry dates" rows={data?.batches} error={error} empty="No batch expires within 120 days."
  states={[['Expired',row=>row.days<0],['Within 30 days',row=>row.days>=0&&row.days<=30],['31 to 90 days',row=>row.days>30&&row.days<=90],['91 to 120 days',row=>row.days>90]]}
  columns={[['Product',row=>row.code],['Description 1',row=>row.name],['Site',row=>row.site],['Batch',row=>row.lot],['Expiry date',row=>day(row.expiry)],['Days left',row=>String(row.days),true],['Quantity',row=>quantity(row.quantity),true],['Unit',row=>row.unit],...(data?.batches[0]?.value!==undefined?[[`Value (${money.code})`,row=>money.show(row.value),true] as GridColumn<Row>]:[])]}
  late={['Days left',row=>row.days<0]}
  goes={[['Expiry dates','EXPIRY',row=>({find:row.code,days:'120'})],['Product','PRODUCTS',row=>({number:row.code})],['Stock by product','STOCK',row=>({find:row.code})]]}/>
}
/** What is under the minimum of its branch, and whether it is on its way. */
export function MinimumTable(){
 const {data,error}=useLoad<{stock:Row[]}>('stock.list'),level=(row:Row)=>Math.max(0,Math.round(num(row.quantity)/num(row.minimum)*100));
 return <Follow label="Minimum stock" rows={data?.stock.filter(row=>row.short&&row.active).sort((a,b)=>level(a)-level(b))} error={error} empty="Every item is above its minimum."
  states={[['Out of stock',row=>num(row.quantity)<=0],['Nothing on order',row=>!num(row.coming)],['On order',row=>num(row.coming)>0]]}
  columns={[['Product',row=>row.code],['Description 1',row=>row.name],['Site',row=>row.site],['Quantity',row=>quantity(row.quantity)||'0',true],['Minimum',row=>quantity(row.minimum),true],['Level %',row=>String(level(row)),true],['To order',row=>quantity(row.short),true],['On order',row=>figure(row.coming),true],['Unit',row=>row.unit]]}
  late={['Quantity',row=>num(row.quantity)<=0]}
  goes={[['Minimum stock','MINIMUM',row=>({find:row.code})],['Product','PRODUCTS',row=>({number:row.code})],['Purchase request','REQUEST_NEW',()=>({})],['Purchase orders','PURCHASE_ORDER_LINES',row=>({product:row.code})]]}/>
}
/** Who still has to pay, or whom we still have to pay: how much, since when, and by how late it is. */
export function DebtTable({by}:{by:'customer'|'supplier'}){
 const money=useMoney(),{data,error}=useLoad<{parties:Row[];items:Row[]}>('aged',{by}),mine=by==='customer',open=new Map<string,Row[]>();for(const one of data?.items||[])if(one.due&&num(one.open)>0)open.set(one.party,[...(open.get(one.party)||[]),one]); // They come with the first due first
 const rows=data?.parties.filter(one=>num(one.total)>0).map((one):Row=>({...one,late:String(num(one.d30)+num(one.d60)+num(one.d90)+num(one.over)),due:open.get(one.party)?.[0].due||'',days:open.get(one.party)?.[0].days||0,count:open.get(one.party)?.length||0})).sort((a,b)=>b.days-a.days||num(b.total)-num(a.total));
 return <Follow label={mine?'Customers who owe':'Bills to pay'} rows={rows} error={error} empty={mine?'No customer owes anything.':'There is nothing to pay.'}
  states={[['Not due yet','later'],['1 to 30 days late','d30'],['31 to 60 days late','d60'],['61 to 90 days late','d90'],['More than 90 days late','over']].map(([name,key]):State=>[name,row=>num(row[key])>0])}
  columns={[['BP',row=>row.party],['Company name',row=>row.partyName],['Days late',row=>String(row.days),true],['Due date',row=>row.due&&day(row.due)],[`To pay (${money.code})`,row=>money.show(row.total),true],[`Overdue (${money.code})`,row=>num(row.late)?money.show(row.late):'',true],['Open items',row=>String(row.count),true],['Telephone',row=>row.phone]]}
  late={['Days late',row=>row.days>0]}
  goes={[...(mine?[['Customer account inquiry','CUSTOMER_HUB',row=>({number:row.party})],['Customer statement','STATEMENT',row=>({party:row.party})]] as Go[]:[['Supplier','SUPPLIERS',row=>({number:row.party})]] as Go[]),['Open items','OPEN_ITEMS',row=>({party:row.party,...(mine?{}:{state:'Suppliers'})})],['Account inquiry','ACCOUNT_INQUIRY',row=>({party:row.party})]]}/>
}
/** What came in from each customer against all that was ordered, and the difference. Each opens the transactions behind it. */
export function CashCustomerTable(){
 const money=useMoney(),{data,error}=useLoad<{customers:Row[]}>('cash.customer'),rows=data?.customers.filter(one=>num(one.ar)||num(one.orders)).sort((a,b)=>Math.abs(num(b.difference))-Math.abs(num(a.difference))),seen=(state:string)=>(row:Row)=>({site:row.site,party:row.party,state});
 return <Follow label="Cash customer" rows={rows} error={error} empty="There are no orders yet."
  states={[['To be paid',row=>num(row.difference)<0],['Paid too much',row=>num(row.difference)>0],['No difference',row=>!num(row.difference)]]}
  columns={[['Sales site',row=>row.site],['Customer',row=>row.party],['Company name',row=>row.partyName],[`A/R (${money.code})`,row=>money.show(row.ar),true],[`Orders (${money.code})`,row=>money.show(row.orders),true],[`Difference (${money.code})`,row=>money.show(row.difference),true]]}
  late={[`Difference (${money.code})`,row=>num(row.difference)<0,row=>num(row.difference)>0]}
  goes={[['Pending transactions','CASH_CUSTOMER',seen('Pending transactions')],['Payments','CASH_CUSTOMER',seen('Payments')],['Orders','CASH_CUSTOMER',seen('Orders')],['All transactions','CASH_CUSTOMER',seen('All transactions')]]}/>
}
