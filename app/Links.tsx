// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {api,useLoad,useSave,useSession,type User} from './api';
import {crumbsOf} from './menu';
import {ADMIN} from './People';
import {Fields,Page,Section,Table,Text} from './parts';

type Link={user:number;made:number;expires:number;used:number};
const when=(seconds:number)=>new Date(seconds*1000).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
/** A link for one person that signs them in without a password, for some days. */
export default function Links(){
 const {go}=useSession(),people=useLoad<{users:User[]}>('users.list'),{data,error:failed,load}=useLoad<{links:Link[];address:string}>('links.list'),[days,setDays]=useState('3'),[fresh,setFresh]=useState<Record<number,string>>({}),[done,setDone]=useState(''),{error,busy,save}=useSave();
 const users=(people.data?.users||[]).filter(user=>user.role!==ADMIN&&user.active),linkOf=(user:User)=>data?.links.find(one=>one.user===user.id),at=data?.address||(typeof location==='undefined'?'':location.origin);
 const make=(some:User[])=>save(async()=>{setDone('');const made:Record<number,string>={};try{for(const user of some)made[user.id!]=`${at}/#link=${(await api('links.make',{user:user.id,days})).token}`}finally{setFresh(all=>({...all,...made}));await load()}setDone(`${some.length===1?`The link of ${some[0].name} is`:`${some.length} links are`} ready. Copy now: a link shows only once.`)});
 const copy=(text:string,said:string)=>save(async()=>{await navigator.clipboard.writeText(text);setDone(said)}),stop=(user:User)=>save(async()=>{await api('links.stop',{user:user.id});setFresh(({[user.id!]:_,...rest})=>rest);await load();setDone(`The link of ${user.name} has ended`)});
 const ready=users.filter(user=>fresh[user.id!]);
 return <Page crumbs={crumbsOf('LINKS')} title="Temporary links" error={failed||people.error||error} notice={done} closes rail={{Refresh:()=>{load();people.load()}}}>
  <Section title="New links" note="Whoever opens a link works as that person, with their access and branches, until it ends. Send each one only to its own person. A new link ends the earlier one of that person. Administrators sign in with a password."><Fields><Text label="Days" required number limit={2} width={100} help="From now, 1 to 30" value={days} onChange={setDays}/></Fields>
   <div className="cw-row"><button type="button" className="sx-pill cw-main" disabled={busy||!users.length} onClick={()=>make(users)}>Make a link for everyone</button>{ready.length>0&&<button type="button" className="sx-pill" onClick={()=>copy(ready.map(user=>`${user.name} (${user.username}): ${fresh[user.id!]}`).join('\n'),'The new links are copied')}>Copy the new links</button>}</div>
   {data&&!data.address&&<p className="cw-note">Tote is open on this computer only, so these links work here and nowhere else. For links that work anywhere, make them in the Tote that is on the internet.</p>}</Section>
  <Section title="Users"><Table label="Users" rows={users} empty="There are no users yet, other than administrators." columns={[{label:'Name',show:user=>user.name},{label:'Login',show:user=>user.username},{label:'Role',show:user=>user.role},{label:'Works until',show:user=>{const link=linkOf(user);return link?when(link.expires):'No link'}},{label:'Last opened',show:user=>{const link=linkOf(user);return link?.used?when(link.used):''}},
   {label:'Link',acts:true,show:user=>fresh[user.id!]?<button type="button" title={fresh[user.id!]} onClick={()=>copy(fresh[user.id!],`The link of ${user.name} is copied`)}>Copy</button>:<button type="button" disabled={busy} onClick={()=>make([user])}>{linkOf(user)?'Make a new one':'Make'}</button>},{label:'End',acts:true,show:user=>linkOf(user)?<button type="button" disabled={busy} onClick={()=>stop(user)}>End now</button>:''}]}/></Section></Page>
}
