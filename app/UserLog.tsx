'use client';
import {useEffect,useState} from 'react';
import {clock} from './Alerts';
import {api,saveCsv,useLoad,useSession,type User} from './api';
import {DOCUMENTS} from './Documents';
import {crumbsOf,linksOf,useMenu} from './menu';
import {Choice,Fields,Page,Section,Table,Text} from './parts';

type Row=Record<string,any>;
type Log={people:Row[];visits:Row[];acts:Row[];signs:Row[]};
const iso=(back:number)=>{const day=new Date(Date.now()-back*864e5);return new Date(day.getTime()-day.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
export const place=(ip:string)=>ip==='127.0.0.1'?'This computer':ip;
const spent=(seconds:number)=>{const minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60);return hours?`${hours} h ${minutes%60} min`:minutes?`${minutes} min`:`${seconds} s`};
const device=(agent:string)=>{const find=(names:[RegExp,string][])=>names.find(([test])=>test.test(agent))?.[1]||'';return [find([[/Edg\//,'Edge'],[/OPR\//,'Opera'],[/Firefox\//,'Firefox'],[/Chrome\//,'Chrome'],[/Safari\//,'Safari']]),find([[/iPhone/,'iPhone'],[/iPad/,'iPad'],[/Android/,'Android'],[/Windows/,'Windows'],[/Mac OS/,'Mac'],[/Linux/,'Linux']])].filter(Boolean).join(', ')||agent.slice(0,40)||'Unknown'};
/** Who used the app, from where, for how long and for what, and the signs that someone copies it. */
export default function UserLog(){
 const {go}=useSession(),[from,setFrom]=useState(()=>iso(6)),[to,setTo]=useState(()=>iso(0)),[user,setUser]=useState(''),{data,error,load}=useLoad<Log>('log.list',{from,to,user}),people=useLoad<{users:User[]}>('users.list'),links=linksOf(useMenu());
 useEffect(()=>{api('signs.seen').then(()=>dispatchEvent(new Event('tote-saved'))).catch(()=>{})},[]);
 const about=(row:Row)=>row.thing==='screen'?links.find(link=>link.code===row.detail)?.label||(row.detail==='HOME'?'Home':row.detail==='PASSWORD'?'Password':row.detail):[DOCUMENTS[row.thing]?.title||row.thing,row.detail].filter(Boolean).join(' ');
 const file=()=>saveCsv('User log',[['Time','Name','Login','IP address','What','About'],...data!.acts.map(row=>[clock(row.time),row.name,row.username,row.ip,row.did,about(row)]),[],['Started','Name','Login','IP address','Device','Last seen','Time spent (minutes)'],...data!.visits.map(row=>[clock(row.started),row.name,row.username,row.ip,row.agent,clock(row.last),String(Math.round(row.seconds/60))])]);
 return <Page crumbs={crumbsOf('USER_LOG')} title="User log" error={error} onClose={()=>go('HOME')} tabs={['Signs of copying','Time in the app','Visits','Activity']} rail={{Refresh:load,Print:()=>window.print(),Export:!!data?.acts.length&&file}}>
  <Fields><Text label="From" type="date" width={160} value={from} onChange={setFrom}/><Text label="To" type="date" width={160} value={to} onChange={setTo}/><Choice label="User" width={240} empty="Everyone" value={user} onChange={setUser} options={(people.data?.users||[]).map(one=>[one.username,one.name])}/></Fields>
  <Section title="Signs of copying" note="These are signs, not proof. A photo of the screen, or files taken from this computer, cannot be seen here."><Table label="Signs of copying" rows={data?.signs||[]} empty="No signs in these days." columns={[{label:'Last time',show:row=>clock(row.last)},{label:'Sign',show:row=>row.what},{label:'User',show:row=>row.name||'Not signed in'},{label:'IP address',show:row=>place(row.ip)},{label:'Device',show:row=><span title={row.agent}>{device(row.agent)}</span>},{label:'Detail',show:row=>row.detail},{label:'Times',right:true,show:row=>String(row.count)}]}/></Section>
  <Section title="Time in the app" note="Time counts while the app is open in front and in use. It stops after 5 minutes without a click or a key."><Table label="Time in the app" rows={data?.people||[]} empty="Nobody signed in in these days." columns={[{label:'User',show:row=>row.name},{label:'Login',show:row=>row.username},{label:'Time spent',right:true,show:row=>spent(row.seconds)},{label:'Visits',right:true,show:row=>String(row.visits)},{label:'IP addresses',right:true,show:row=>String(row.places)},{label:'Last seen',show:row=>clock(row.last)}]}/></Section>
  <Section title="Visits" note="The last 500."><Table label="Visits" rows={data?.visits||[]} empty="No visits in these days." columns={[{label:'Started',show:row=>clock(row.started)},{label:'User',show:row=>row.name},{label:'IP address',show:row=>place(row.ip)},{label:'Device',show:row=><span title={row.agent}>{device(row.agent)}</span>},{label:'Last seen',show:row=>clock(row.last)},{label:'Time spent',right:true,show:row=>spent(row.seconds)}]}/></Section>
  <Section title="Activity" note="The last 1,000. The log is kept for 180 days."><Table label="Activity" rows={data?.acts||[]} empty="Nothing was done in these days." columns={[{label:'Time',show:row=>clock(row.time)},{label:'User',show:row=>row.name},{label:'IP address',show:row=>place(row.ip)},{label:'What',show:row=>row.did},{label:'About',show:about}]}/></Section></Page>
}
