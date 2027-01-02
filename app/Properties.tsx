// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {clock} from './Alerts';
import {amount,useLoad} from './api';
import {Window} from './lines';
import {Fields,Message,Table,Text} from './parts';

type Row=Record<string,any>;
const figure=(value:string)=>/^-?\d+\.\d{4}$/.test(value)?amount(value):/^\d{4}-\d\d-\d\d$/.test(value)?value.split('-').reverse().join('/'):value.replace(/(\d)\.0000$/,'$1');
/** Who did what with a document and when. Every time is a line of its own: a later change never takes the place of one before it. */
export default function Properties({kind,number,title=number,onClose}:{kind:string;number:string;/** What it is called, when that is not its number. */title?:string;onClose:()=>void}){
 const {data,error}=useLoad<{events:Row[]}>('documents.history',{kind,number}),events=data?.events||[],who=(one?:Row)=>one?`${one.name||one.user}, ${clock(one.time)}`:'',made=events.find(one=>one.type==='Created'),changed=events.findLast(one=>one.type==='Changed'),posted=events.findLast(one=>['Posted','Validated'].includes(one.type));
 const rows=events.toReversed().flatMap(one=>one.changes.length?one.changes.map(([field,was,now]:string[])=>({...one,field,was,now})):[one]) as Row[];
 return <Window title={`Properties ${title}`} onClose={onClose}>{error&&<Message bad>{error}</Message>}
  <Fields><Text label="Created" width={300} value={who(made)}/><Text label="Last change" width={300} value={who(changed)}/><Text label="Posted or validated" width={300} value={who(posted)}/></Fields>
  <Table label="Record" rows={rows} empty={data?'Nothing is recorded.':'Loading…'} columns={[{label:'Date and time',show:row=>clock(row.time)},{label:'User',show:row=>row.user},{label:'Name',show:row=>row.name},{label:'Action',show:row=>row.type},{label:'Field',show:row=>row.field||''},{label:'Before',show:row=>figure(row.was||'')},{label:'After',show:row=>figure(row.now||'')}]}/></Window>
}
