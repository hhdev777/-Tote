// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {Fragment,useState,type FormEvent} from 'react';
import access from '../lib/permissions.json';
import {api,useLoad,useSave,useSession,type User} from './api';
import {Passwords} from './CompanyForm';
import Legal from './Legal';
import {crumbsOf} from './menu';
import {Choice,Fields,Message,Page,Section,Text,Tick} from './parts';
import ToteSidebar from './ToteSidebar';

export const ADMIN='Administrator';
const roles=access.roles as Record<string,string[]>,ACTIONS:[string,string][]=[['view','See'],['create','Create'],['modify','Change'],['validate','Validate or approve'],['post','Post'],['delete','Delete']];
const NEW:User={username:'',name:'',role:'',permissions:[],sites:[],active:true};

/** The app's own name and logo. */
const Brand=()=><img className="cw-tote" src="/assets/tote-logo.png" alt="Tote"/>;
export function SignIn({ended}:{/** Why the link did not sign anyone in. */ended?:string}){
 const {boot,refresh}=useSession(),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[remember,setRemember]=useState(false),{error,busy,save}=useSave();
 return <div className="sf cw cw-door"><form onSubmit={(event:FormEvent)=>{event.preventDefault();save(async()=>{await api('signin',{username,password,remember});await refresh()})}}>
  <Brand/><h1>{boot.company?.logo&&<img src={boot.company.logo} alt=""/>}{boot.company?.name}</h1>{(error||ended)&&<Message bad>{error||ended}</Message>}
  <Text label="Login" required width={400} complete="username" value={username} onChange={setUsername}/><Text label="Password" type="password" required width={400} complete="current-password" value={password} onChange={setPassword}/>
  <Tick label="Remember me on this computer" checked={remember} onChange={setRemember}/><button className="sx-pill cw-main" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form><Legal door/></div>
}

export function ChangePassword(){
 const {go}=useSession(),[current,setCurrent]=useState(''),[password,setPassword]=useState(''),[again,setAgain]=useState(''),[done,setDone]=useState(''),{error,busy,save,setError}=useSave();
 return <Page crumbs={['All']} title="Change password" error={error} notice={done} onClose={()=>go('HOME')}><form onSubmit={(event:FormEvent)=>{event.preventDefault();setDone('');if(password!==again)return setError('The two passwords are not the same');save(async()=>{await api('password.change',{current,password});setCurrent('');setPassword('');setAgain('');setDone('Your password is changed')})}}>
  <Section title="Your password"><Fields><Text label="Current password" type="password" required complete="current-password" value={current} onChange={setCurrent}/><Passwords required password={password} again={again} onPassword={setPassword} onAgain={setAgain}/></Fields><button className="sx-pill cw-main" disabled={busy}>Change password</button></Section></form></Page>
}

export function Users(){
 const {go,boot,refresh,params}=useSession(),{data,error:failed,load}=useLoad<{users:User[]}>('users.list'),[draft,setDraft]=useState<User|null>(null),[again,setAgain]=useState(''),[done,setDone]=useState(''),{error,busy,save,setError}=useSave();
 const place=params.toString(),[drawn,setDrawn]=useState(place);if(drawn!==place){setDrawn(place);setDraft(null);setAgain('')}
 const users=data?.users||[],isNew=params.has('new'),at=isNew?-1:Math.max(0,users.findIndex(user=>user.username===params.get('number'))),held=users[at],user=draft||(isNew?NEW:held),rest=user?.password||'';
 const move=(to:Record<string,string>)=>{setDraft(null);setAgain('');setDone('');setError('');go('USERS',to)},to=(index:number)=>index!==at&&!!users[index]&&(()=>move({number:users[index].username})),set=(change:Partial<User>)=>{setDraft({...user!,...change});setDone('')};
 const send=()=>{if(rest!==again)return setError('The two passwords are not the same');save(async()=>{const saved=(await api('users.save',{user})).user as User;await load();if(saved.id===boot.user!.id)await refresh();setDraft(null);setAgain('');go('USERS',{number:saved.username});setDone(`${saved.name} is saved`)})};
 const has=(permission:string)=>user!.permissions.includes(permission);
 function tick(key:string,action:string,on:boolean){const drop=on?[]:action==='view'?ACTIONS.map(([name])=>`${key}.${name}`):[`${key}.${action}`];set({permissions:[...new Set([...user!.permissions.filter(p=>!drop.includes(p)),...(on?[`${key}.view`,`${key}.${action}`]:[])])]})}
 return <Page crumbs={crumbsOf('USERS')} title={isNew?'User: new':held?`User ${held.username}`:'Users and access'} error={failed||error} notice={done} onClose={()=>go('HOME')} arrows={[to(0),to(at-1),to(at+1),to(users.length-1)]} tabs={['Branches','Password','Function profile']}
  rail={{New:!isNew&&(()=>move({new:'1'})),Save:!isNew&&!!draft&&!busy&&send,Create:isNew&&!busy&&send,Cancel:(!!draft||isNew)&&(()=>move(held?{number:held.username}:{})),Refresh:()=>{setDraft(null);load()}}}
  sidebar={<ToteSidebar initialWidth={284} sections={[{title:'Users',columns:['Login','Name','Role'],widths:[100,130,100],rows:users.map(row=>[row.username,row.name,row.role]),captured:true,single:true}]} onSelect={row=>move({number:row[0]})}/>}>
  {data&&user&&<><Section title="User" home><Fields><Text label="Name" required limit={80} value={user.name} onChange={name=>set({name})}/><Text label="Login" required limit={32} help="Small letters and digits" value={user.username} onChange={username=>set({username:username.toLowerCase()})}/>
    <Choice label="Role" required options={Object.keys(roles).map(role=>[role,role])} help="Fills in the usual access below" value={user.role} onChange={role=>set({role,permissions:roles[role]||[]})}/></Fields>
    <Tick label="Active" help="Someone who is not active cannot sign in" checked={user.active} onChange={active=>set({active})}/></Section>
   <Section title="Branches" note={user.role===ADMIN?'An administrator works in every branch.':'This person sees and works in these branches only.'}>{user.role!==ADMIN&&<div className="cw-ticks">{boot.sites!.map(site=><Tick key={site.code} label={`${site.name} (${site.code})`} checked={user.sites.includes(site.code)} onChange={on=>set({sites:on?[...user.sites,site.code]:user.sites.filter(code=>code!==site.code)})}/>)}</div>}</Section>
   <Section title="Password" note={isNew?undefined:'Leave it empty to keep the present one.'}><Fields><Passwords required={isNew} password={rest} again={again} onPassword={password=>set({password})} onAgain={setAgain}/></Fields></Section>
   <Section title="Function profile" note={user.role===ADMIN?'An administrator can do everything, and gives the others their access.':'Tick what this person may do. A function without a tick does not show in their menu.'}>
    {user.role!==ADMIN&&<div className="sx-grid cw-access" tabIndex={0} role="region" aria-label="Function profile"><table><thead><tr><th>Function</th>{ACTIONS.map(([,label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{access.functions.map(f=><tr key={f.key}><td>{f.label}</td>{ACTIONS.map(([action,label])=><td key={action}>{f.actions.includes(action)&&<input type="checkbox" aria-label={`${label} ${f.label.toLowerCase()}`} checked={has(`${f.key}.${action}`)} onChange={event=>tick(f.key,action,event.target.checked)}/>}</td>)}</tr>)}</tbody></table></div>}</Section></>}
 </Page>
}
