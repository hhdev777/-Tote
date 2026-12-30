// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import profile from '../lib/profile.json';
import {amount,api,day,quantity,typed,useLoad,useSave,useSession} from './api';
import {DOCUMENTS,statusOf} from './Documents';
import {crumbsOf} from './menu';
import {PrintDocument} from './Print';
import {Choice,Fields,Message,Page,Section,Table,Text,Tick,type Button,type Column} from './parts';
import ToteSidebar from './ToteSidebar';

type Row=Record<string,any>;
const word=DOCUMENTS.count,CODE=word.code,today=()=>new Date().toLocaleDateString('sv-SE');
/** Stock counts: a list of what should be there, what was found, and the difference that goes into the stock. */
export default function Counts(){
 const {boot,can,go,params,picked}=useSession(),sites=boot.sites!.filter(one=>one.active),branch=(code?:string)=>boot.sites!.find(one=>one.code===code)?.name||'';
 const list=useLoad<{documents:Row[]}>('documents.list',{kind:'count'}),rows=list.data?.documents||[],create=can('counts.create'),isNew=create&&(params.has('new')||!!list.data&&!rows.length),open=isNew?'':params.get('number')||rows[0]?.number||'';
 const got=useLoad<{document:Row}>(open?'documents.get':null,{kind:'count',number:open}),row=got.data?.document.number===open?got.data!.document:undefined,choices=useLoad<Row>(isNew?'choices':null,{kind:'count'}).data;
 const [draft,setDraft]=useState<Row|null>(null),[done,setDone]=useState(''),{error,busy,save,setError}=useSave(),place=isNew?'new':open,[drawn,setDrawn]=useState(place);if(drawn!==place){setDrawn(place);setDraft(null);setError('')}
 const start:Row={site:(picked.length===1?sites.find(one=>one.code===picked[0]):null)?.code||(sites.find(one=>one.code===boot.company!.site)||sites[0])?.code||'',date:today(),description:'',group:'',category:'',brand:'',product:'',empty:false},now:Row=isNew?draft||start:start,set=(more:Row)=>{setDraft({...now,...more});setDone('')};
 const edit=row?.state==='Open'&&can('counts.modify'),counted:Record<number,string>=!isNew&&draft||{},value=(line:Row,at:number)=>counted[at]??quantity(line.counted),differs=(line:Row,at:number):number|null=>{const text=typed(value(line,at)),found=Number(text);return text&&!Number.isNaN(found)?Math.round((found-Number(line.stock))*1e4)/1e4:null};
 const move=(rest:Record<string,string>)=>{setDone('');go(CODE,rest)},again=async()=>{await Promise.all([list.load(),got.load()])},left=row?.lines.filter((line:Row,at:number)=>!typed(value(line,at))).length||0;
 const make=()=>save(async()=>{const {number}=(await api('create',{kind:'count',...now})).document;setDraft(null);await list.load();go(CODE,{number});setDone(`${number} is created. Its products do not move until it is validated or released.`)});
 const keep=()=>save(async()=>{await api('create',{kind:'count',number:open,lines:row!.lines.map((line:Row,at:number)=>({line:at+1,counted:typed(value(line,at))}))});setDraft(null);await again();setDone(`${open} is saved`)});
 const act=(action:string,said:string)=>()=>save(async()=>{await api(action,{kind:'count',number:open});await again();setDone(`${open} is ${said}`)});
 const buttons:Button[]=row?.state==='Open'&&!draft?[...(can('counts.validate')&&!left?[{label:'Validation',main:true,off:busy,run:act('validate','validated'),ask:'The differences go into the stock. This cannot be undone. Validate the count?'}]:[]),...(can('counts.modify')?[{label:'Release',off:busy,run:act('release','released'),ask:'The count ends without changing the stock, and the products can move again. Release it?'}]:[])]:[];
 const at=rows.findIndex(one=>one.number===open),to=(index:number)=>!isNew&&index!==at&&!!rows[index]&&(()=>move({number:rows[index].number})),costs=row?.lines[0]&&'unitCost' in row.lines[0];
 const worth=(row?.lines||[]).reduce((sum:number,line:Row,i:number)=>sum+(differs(line,i)||0)*Number(line.unitCost||0),0);
 const columns:Column<Row>[]=[{label:'Product',show:line=>line.product},{label:'Description',show:line=>line.description},...(row?.lines.some((line:Row)=>line.lot)?[{label:'Batch',show:(line:Row)=>line.lot},{label:'Expiry date',show:(line:Row)=>line.expiry&&day(line.expiry)}]:[]),{label:'Unit',show:line=>line.unit},{label:'In stock',right:true,show:line=>quantity(line.stock)||'0'},
  {label:'Counted',right:true,show:(line,i)=>edit?<input className="cw-cell" inputMode="decimal" aria-label={`Counted on line ${i+1}`} value={value(line,i)} onChange={event=>{setDraft({...counted,[i]:event.target.value});setDone('')}}/>:line.counted?quantity(line.counted)||'0':''},
  {label:'Difference',right:true,show:(line,i)=>{const by=differs(line,i);return by===null?'':quantity(by.toFixed(4))||'0'}},...(costs?[{label:'Difference at cost',right:true,show:(line:Row,i:number)=>{const by=differs(line,i);return by?amount((by*Number(line.unitCost)).toFixed(4)):''}}]:[])];
 const pick=(label:string,key:string,options:[string,string][])=><Choice label={label} width={200} empty="All" options={options} value={now[key]} onChange={value=>set({[key]:value})}/>,named=(all?:Row[]):[string,string][]=>(all||[]).map(one=>[one.code,`${one.code} ${one.name}`]);
 return <Page crumbs={crumbsOf(CODE)} title={isNew?`${word.title}: new`:open?`${word.title} ${open}`:word.title} error={list.error||got.error||error} notice={done||undefined} onClose={()=>go('HOME')} buttons={buttons} arrows={[to(0),to(at-1),to(at+1),to(rows.length-1)]} tabs={row?['Lines']:undefined}
  rail={{...(create?{New:!isNew&&(()=>move({new:'1'}))}:{}),...(can('counts.modify')?{Save:edit&&!!draft&&!busy&&keep}:{}),...(create?{Create:isNew&&!!choices&&!busy&&make}:{}),...(create||can('counts.modify')?{Cancel:(!!draft||isNew&&rows.length>0)&&(()=>{setDraft(null);if(isNew)move({})})}:{}),Refresh:()=>{setDraft(null);again()},Print:!!row&&!draft&&(()=>window.print())}}
  sidebar={<ToteSidebar initialWidth={284} sections={[{title:word.list,columns:[word.number,'Date','Status'],widths:[170,92,120],rows:rows.map(one=>[one.number,day(one.date),statusOf(one)]),captured:true,single:true}]} onSelect={one=>move({number:one[0]})}/>}>
  {row&&!draft&&<PrintDocument row={row} extra={{}} numbers={{number:word.number,party:''}}/>}{list.data&&!open&&!isNew&&<Message>There are no stock counts yet.</Message>}
  {isNew&&choices&&<Section title="Stock count" home note="Lists what should be in stock now. Until the count is validated or released, the products on it cannot move at this branch."><Fields><Choice must label={word.site} required width={200} options={sites.map(one=>[one.code,`${one.name} (${one.code})`])} value={now.site} onChange={site=>set({site})}/><Text label={word.date} type="date" width={150} value={now.date} onChange={date=>set({date})}/><Text label="Description" limit={200} width={320} value={now.description} onChange={description=>set({description})}/></Fields>
   <Fields>{pick('Group','group',profile.groups.map(one=>[one,one]))}{pick('Category','category',named(choices.categories))}{pick('Brand','brand',named(choices.brands))}{pick('Product','product',named(choices.products))}</Fields><Tick label="Also products with no stock" help="For goods without an expiry date, in case some are found" checked={now.empty} onChange={empty=>set({empty})}/></Section>}
  {row&&<><Section title="Stock count" home><Fields><Text label={word.site} width={120} help={branch(row.site)} value={row.site}/><Text label={word.number} width={200} value={row.number}/><Text label={word.date} width={150} value={day(row.date)}/><Text label="Status" width={150} value={statusOf(row)}/><Text label="Description" width={320} value={row.description}/><Text label="Made by" width={180} help={[row.changedBy&&`Changed by ${row.changedBy}`,row.validatedBy&&`Validated by ${row.validatedBy}`].filter(Boolean).join(', ')||undefined} value={row.createdBy}/></Fields></Section>
   <Section title="Lines" note={row.state==='Open'?`${left?`${left} of ${row.lines.length} still to count`:'Everything is counted'}. Enter 0 where there is nothing.`:undefined}>{costs&&<Fields><Text label="Difference at cost" number width={180} value={amount((Math.round(worth*1e4)/1e4).toFixed(4))}/></Fields>}<Table label="Lines" rows={row.lines as Row[]} empty="" columns={columns}/></Section></>}
 </Page>
}
