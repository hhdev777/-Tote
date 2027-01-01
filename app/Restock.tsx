// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {api,quantity,typed,useLoad,useSave,useSession} from './api';
import {crumbsOf} from './menu';
import {Choice,Fields,Message,Page,PAGE,Section,Table,Text,turn,type Column} from './parts';
import {Report} from './Print';
type Row=Record<string,any>;
const day=(back=0)=>{const date=new Date();date.setDate(date.getDate()-back);return date.toLocaleDateString('sv-SE')},figure=(value?:string)=>value?quantity(value)||'0':'';
/** A purchase request made from what is there: every product with its stock, its sales and what is on the way, and the quantity to ask for next to it. */
export default function Restock(){
 const {boot,can,go,picked}=useSession(),company=boot.company! as Row,places=boot.sites!.filter(one=>one.active),seen=can('stock.view');
 const [site,setSite]=useState((picked.length===1?places.find(one=>one.code===picked[0]):null)?.code||(places.find(one=>one.code===company.site)||places[0])?.code||''),[wanted,setWanted]=useState<Record<string,string>>({}),[find,setFind]=useState(''),[asked,setAsked]=useState(''),[page,setPage]=useState(0);
 const source=company.headOffice&&company.headOffice!==site&&places.some(one=>one.code===company.headOffice)?company.headOffice as string:'',sites=source?[site,source]:[site];
 const products=useLoad<{products:Row[]}>('choices',{kind:'request'}),stock=useLoad<{stock:Row[]}>(seen&&site?'stock.list':null,{sites}),sales=useLoad<{products:Row[]}>(seen&&site?'stock.speed':null,{sites:[site],from:day(30),to:day()}),{error,busy,save}=useSave();
 const at=(code:string,where:string)=>stock.data?.stock.find(one=>one.code===code&&one.site===where),sold=new Map((sales.data?.products||[]).map(one=>[one.code,one.sold as string])),word=asked.trim().toLowerCase();
 const rows=(products.data?.products||[]).filter(one=>!word||`${one.code} ${one.name}`.toLowerCase().includes(word)),lines=Object.entries(wanted).filter(([,value])=>Number(typed(value))>0),search=()=>{setPage(0);setAsked(find)};
 const shows:[string,(row:Row)=>string,boolean][]=[['Product',row=>row.code,false],['Description 1',row=>row.name,false],['Available Stock',row=>source?figure(at(row.code,source)?.available):'',true],['SALES LAST 30 DAYS',row=>figure(sold.get(row.code)),true],['Requester Site Stock',row=>figure(at(row.code,site)?.quantity),true],['Quantity Ordered',row=>wanted[row.code]||'',true],['Pending Orders',row=>figure(at(row.code,site)?.coming),true],['In transit',()=>'',true]];
 const send=()=>save(async()=>{const {document}=await api('create',{kind:'request',site,date:day(),lines:lines.map(([product,value])=>({product,quantity:typed(value)}))});go('REQUESTS',{number:document.number})});
 return <Page crumbs={crumbsOf('REQUEST_NEW')} title="Purchase Request" error={products.error||stock.error||sales.error||error} closes buttons={[{label:'Create',main:true,off:busy||!lines.length||!site,run:send},{label:'Search',run:search},...turn(page,rows.length,setPage)]} tabs={['Purchase Request','Lines']} rail={{Create:!busy&&lines.length>0&&!!site&&send,Refresh:()=>{products.load();stock.load();sales.load()},Print:rows.length>0&&(()=>window.print())}}>
  {products.data&&<Report title="Purchase Request" asked={[['Company',company.legalName],['Request site',places.find(one=>one.code===site)?.name||site],...(source?[['Supplier Site',source] as [string,string]]:[])]} heads={shows.map(([label,,right])=>[label,right])} rows={rows.map(row=>shows.map(one=>one[1](row)))}/>}
  <Section title="Purchase Request" home><form onSubmit={event=>{event.preventDefault();search()}}><Fields><Choice label="Request site" required width={220} options={places.map(one=>[one.code,`${one.name} (${one.code})`])} value={site} onChange={setSite}/><Text label="Supplier Site" width={220} value={source}/><Text label="Request no." width={200} help="Given when it is created" value=""/><Text label="Product filter" type="search" width={220} limit={60} value={find} onChange={setFind}/></Fields><button hidden>Search</button></form></Section>
  <Section title="Lines">{!seen&&<Message>Stock and sales are shown to those who may see the stock.</Message>}{products.data&&<Table label="Lines" rows={rows.slice(page*PAGE,page*PAGE+PAGE)} empty="No product matches." columns={shows.map(([label,show,right]):Column<Row>=>({label,right,show:row=>label!=='Quantity Ordered'?show(row):<input className="cw-cell" inputMode="decimal" aria-label={`Quantity of ${row.code}`} value={wanted[row.code]||''} onChange={event=>setWanted({...wanted,[row.code]:event.target.value})}/>}))}/>}</Section>
 </Page>
}
