// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {api,day,useLoad,useSave,useSession} from './api';
import {crumbsOf} from './menu';
import {Page,Section,Table,type Button} from './parts';

type Period={from:string;to:string;closed:boolean;by:string;on:string;ended:boolean;waiting:number};
/** The accounting periods: closed one after the other, so that nothing changes in a month that is finished. */
export default function Periods(){
 const {can,go}=useSession(),{data,error:failed,load}=useLoad<{periods:Period[]}>('periods.list'),[done,setDone]=useState(''),{error,busy,save}=useSave(),rows=data?.periods||[],next=rows.findLast(one=>!one.closed),last=rows.find(one=>one.closed),name=(one:Period)=>`${day(one.from)} to ${day(one.to)}`;
 const run=(action:string,one:Period,said:string)=>()=>save(async()=>{setDone('');await api(action,{to:one.to});await load();setDone(`${name(one)} is ${said}`)});
 const buttons:Button[]=can('periods.validate')?[...(next?.ended?[{label:'Close period',main:true,off:busy,run:run('periods.close',next,'closed'),ask:`Nothing can be entered, posted or deleted from ${name(next)} after this. Close it?`}]:[]),...(last?[{label:'Open last period',off:busy,run:run('periods.open',last,'open again'),ask:`Open ${name(last)} again?`}]:[])]:[];
 return <Page crumbs={crumbsOf('PERIODS')} title="Period closing" error={failed||error} notice={done||undefined} buttons={buttons} onClose={()=>go('HOME')} rail={{Refresh:()=>{setDone('');load()}}}>
  <Section title="Periods" note="Periods are closed in order, once every invoice and payment in them is posted and every delivery and stock count is validated. Quotes and orders can still be changed.">
   {data&&<Table label="Periods" rows={rows} empty="There are no periods yet." columns={[{label:'Start date',show:one=>day(one.from)},{label:'End date',show:one=>day(one.to)},{label:'State',show:one=>one.closed?'Closed':one.ended?'Open':'Current'},{label:'Still to post or validate',right:true,show:one=>one.closed?'':String(one.waiting)},{label:'Closed by',show:one=>one.by},{label:'Closed on',show:one=>one.on&&day(one.on)}]}/>}</Section></Page>
}
