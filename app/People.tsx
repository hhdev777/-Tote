// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {Fragment,useState,type FormEvent} from 'react';
import lists from '../lib/lists.json';
import access from '../lib/permissions.json';
import {api,look,roleOf,useLoad,useSave,useSession,wear,type User} from './api';
import {Passwords} from './CompanyForm';
import Legal from './Legal';
import {crumbsOf,linksOf,menuFor,useMenu} from './menu';
import {Choice,Fields,Logo,Message,Page,Section,Table,Text,Tick} from './parts';
import ToteSidebar from './ToteSidebar';

export const ADMIN='Administrator';
/** As in the store: only those who manage a branch change and delete what is saved. */
const lets=(role:string,permission:string)=>{const [key,action]=permission.split('.'),{roles,actions,except}=access.managers;return roles.includes(role)||!actions.includes(action)||except.includes(key)};
const roles=access.roles as Record<string,string[]>,ACTIONS:[string,string][]=[['view','See'],['create','Create'],['modify','Change'],['validate','Validate or approve'],['post','Post'],['delete','Delete']];
const whole=menuFor(()=>true);
const NEW:User={username:'',name:'',role:'',permissions:[],sites:[],active:true};

/** The app's own name and logo. */
const Brand=()=><Logo className="cw-tote"/>;
export function SignIn({ended}:{/** Why the link did not sign anyone in. */ended?:string}){
 const {boot,refresh}=useSession(),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[remember,setRemember]=useState(false),{error,busy,save}=useSave();
 return <div className="sf cw cw-door"><form onSubmit={(event:FormEvent)=>{event.preventDefault();save(async()=>{await api('signin',{username,password,remember});await refresh()})}}>
  <Brand/><h1>{boot.company?.logo&&<img src={boot.company.logo} alt=""/>}{boot.company?.name}</h1>{(error||ended)&&<Message bad>{error||ended}</Message>}
  <Text label="Login" required width={400} complete="username" value={username} onChange={setUsername}/><Text label="Password" type="password" required width={400} complete="current-password" value={password} onChange={setPassword}/>
  <Tick label="Remember me on this computer" checked={remember} onChange={setRemember}/><button className="sx-pill cw-main" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form><Legal door/></div>
}

type Right={module:string;name:string;/** The screen it opens. */code?:string;/** The permission it goes by; none for what only an administrator does. */key?:string;actions:string[]};
/** Every function as the function profile lists it: its module, its name and what can be done there. */
const RIGHTS:Right[]=(()=>{
 const links=whole.flatMap(area=>linksOf([area]).map(link=>({area:area.label,link})));
 return [...access.functions.map(f=>{const found=links.find(({link})=>link.needs?.split('|').includes(`${f.key}.view`));return {module:found?.area||'',name:f.label,key:f.key,actions:f.actions,code:found?.link.code}}),
  ...links.filter(({link})=>link.needs==='admin').map(({area,link})=>({module:area,name:link.label,code:link.code,actions:[]}))].sort((a,b)=>whole.findIndex(area=>area.label===a.module)-whole.findIndex(area=>area.label===b.module));
})();
/** What a person sees of themselves: who they are, their branches, their password and what they may do. Role and access are given by an administrator. */
/** The colour of the app, each for themselves. It counts as soon as it is pressed. */
function Colour(){
 const {boot}=useSession(),[tone,setTone]=useState(typeof boot.prefs?.tone==='string'?boot.prefs.tone:'teal'),[failed,setFailed]=useState('');
 const choose=(key:string)=>{setTone(key);wear(key);if(boot.prefs)boot.prefs.tone=key;setFailed('');api('prefs.save',{key:'tone',value:key}).catch(problem=>setFailed((problem as Error).message))};
 return <><fieldset className="tn" aria-label="Colour">{(lists.tones as [string,string][]).map(([key,name])=><label key={key} data-tone={key}><input type="radio" name="tone" aria-label={name} checked={tone===key} onChange={()=>choose(key)}/><i><b/><u/><s/></i><span>{name}</span></label>)}</fieldset>{failed&&<Message bad>{failed}</Message>}</>;
}
export function Profile(){
 const {go,boot,can,leave}=useSession(),[current,setCurrent]=useState(''),[password,setPassword]=useState(''),[again,setAgain]=useState(''),[done,setDone]=useState(''),[only,setOnly]=useState(false),{error,busy,save,setError}=useSave(),menu=useMenu();
 const user=boot.user!,admin=user.role===ADMIN,open=linksOf(menu),may=(row:Right)=>row.key?can(`${row.key}.view`):admin,rows=RIGHTS.filter(row=>!only||may(row)),yes=RIGHTS.filter(may).length;
 return <Page crumbs={['All']} title="Your profile" error={error} notice={done} closes tabs={[...(boot.looking?[]:['Colour']),'Branches',...(boot.looking?[]:['Password']),'Function profile']} buttons={[...(admin?[{label:'Users and access',run:()=>go('USERS',{number:user.username})}]:[]),{label:boot.looking?'Stop viewing':'Sign out',run:leave}]}>
  <Section title="User" home note={admin?undefined:'An administrator gives the role, the branches and the access. Ask one if something is missing.'}><Fields><Text label="Name" value={user.name}/><Text label="Login" value={user.username}/><Text label="Role" value={roleOf(user,boot.owner)}/><Text label="Functions you may use" value={`${yes} of ${RIGHTS.length}`}/></Fields></Section>
  {!boot.looking&&<Section title="Colour" note="Only for you, on every device you sign in on. Press one and the app wears it."><Colour/></Section>}
  <Section title="Branches" note={admin?'An administrator works in every branch.':'You see and work in these branches only.'}><Table label="Your branches" rows={boot.sites||[]} empty="No branch yet." columns={[{label:'Code',show:site=>site.code},{label:'Name',show:site=>site.name},{label:'Region',show:site=>site.region},{label:'Active',show:site=>site.active?'Yes':'No'}]}/></Section>
  {!boot.looking&&<Section title="Password" note="After the change, your other devices are signed out."><form onSubmit={(event:FormEvent)=>{event.preventDefault();setDone('');if(password!==again)return setError('The two passwords are not the same');save(async()=>{await api('password.change',{current,password});setCurrent('');setPassword('');setAgain('');setDone('Your password is changed')})}}>
   <Fields><Text label="Current password" type="password" required complete="current-password" value={current} onChange={setCurrent}/><Passwords required password={password} again={again} onPassword={setPassword} onAgain={setAgain}/></Fields><div className="cw-row"><button className="sx-pill cw-main" disabled={busy}>Change password</button></div></form></Section>}
  <Section title="Function profile" note={admin?'An administrator can do everything, and gives the others their access.':'What you may do in each function. One without access does not show in your menu.'}><Tick label="Only what I may use" checked={only} onChange={setOnly}/>
   <Table label="Function profile" rows={rows} empty="Nothing yet. Ask an administrator for access." columns={[{label:'Module',show:row=>row.module},{label:'Function',show:row=>open.some(link=>link.code===row.code)?<button type="button" onClick={()=>go(row.code!)}>{row.name}</button>:row.name},{label:'Access',show:row=>may(row)?'Yes':'No'},{label:'Options',show:row=>row.key?ACTIONS.filter(([action])=>row.actions.includes(action)&&can(`${row.key}.${action}`)).map(([,label])=>label).join(', '):may(row)?'Everything':''}]}/></Section></Page>
}

export function Users(){
 const {go,boot,refresh,params}=useSession(),{data,error:failed,load}=useLoad<{users:User[]}>('users.list'),[draft,setDraft]=useState<User|null>(null),[again,setAgain]=useState(''),[done,setDone]=useState(''),{error,busy,save,setError}=useSave();
 const place=params.toString(),[drawn,setDrawn]=useState(place);if(drawn!==place){setDrawn(place);setDraft(null);setAgain('')}
 const users=data?.users||[],isNew=params.has('new'),at=isNew?-1:Math.max(0,users.findIndex(user=>user.username===params.get('number'))),held=users[at],user=draft||(isNew?NEW:held),shut=!isNew&&!!held?.owner&&boot.owner!==true,rest=user?.password||'';
 const move=(to:Record<string,string>)=>{setDraft(null);setAgain('');setDone('');setError('');go('USERS',to)},to=(index:number)=>index!==at&&!!users[index]&&(()=>move({number:users[index].username})),set=(change:Partial<User>)=>{setDraft({...user!,...change});setDone('')};
 const send=()=>{if(rest!==again)return setError('The two passwords are not the same');save(async()=>{const saved=(await api('users.save',{user})).user as User;await load();if(saved.id===boot.user!.id)await refresh();setDraft(null);setAgain('');go('USERS',{number:saved.username});setDone(`${saved.name} is saved`)})};
 const has=(permission:string)=>user!.permissions.includes(permission);
 // Creating invoices alone shows a person only their own, and no sales figures
 function tick(key:string,action:string,on:boolean){const drop=on?[]:action==='view'?ACTIONS.filter(([name])=>key!=='invoices'||name!=='create').map(([name])=>`${key}.${name}`):[`${key}.${action}`];set({permissions:[...new Set([...user!.permissions.filter(p=>!drop.includes(p)),...(on?[...(key==='invoices'&&action==='create'?[]:[`${key}.view`]),`${key}.${action}`]:[])])]})}
 return <Page crumbs={crumbsOf('USERS')} title={isNew?'User: new':held?`User ${held.username}`:'Users and access'} error={failed||error} notice={done} closes arrows={[to(0),to(at-1),to(at+1),to(users.length-1)]} tabs={shut?[]:['Branches','Password','Function profile']} buttons={held&&!isNew&&!draft&&held.role!==ADMIN?[{label:'View as this user',run:()=>look(held.username)}]:[]}
  rail={{New:!isNew&&(()=>move({new:'1'})),Save:!isNew&&!!draft&&!busy&&send,Create:isNew&&!busy&&send,Cancel:(!!draft||isNew)&&(()=>move(held?{number:held.username}:{})),Refresh:()=>{setDraft(null);load()}}}
  sidebar={<ToteSidebar initialWidth={284} sections={[{title:'Users',columns:['Login','Name','Role'],widths:[100,130,100],rows:users.map(row=>[row.username,row.name,roleOf(row)]),captured:true,single:true}]} onSelect={row=>move({number:row[0]})}/>}>
  {data&&user&&shut&&<Section title="User" home note="This is the account of the developer of Tote. Only the developer can open or change it."><Fields><Text label="Name" value={user.name}/><Text label="Login" value={user.username}/><Text label="Role" value={roleOf(user)}/></Fields></Section>}
  {data&&user&&!shut&&<><Section title="User" home><Fields><Text label="Name" required limit={80} value={user.name} onChange={name=>set({name})}/><Text label="Login" required limit={32} help="Small letters and digits" value={user.username} onChange={username=>set({username:username.toLowerCase()})}/>
    {held?.owner?<Text label="Role" value="Developer"/>:<Choice label="Role" required options={Object.keys(roles).map(role=>[role,role])} help="Fills in the usual access below" value={user.role} onChange={role=>set({role,permissions:roles[role]||[]})}/>}</Fields>
    <Tick label="Active" help="Someone who is not active cannot sign in" checked={user.active} onChange={active=>set({active})}/></Section>
   <Section title="Branches" note={user.role===ADMIN?'An administrator works in every branch.':'This person sees and works in these branches only.'}>{user.role!==ADMIN&&<div className="cw-ticks">{boot.sites!.map(site=><Tick key={site.code} label={`${site.name} (${site.code})`} checked={user.sites.includes(site.code)} onChange={on=>set({sites:on?[...user.sites,site.code]:user.sites.filter(code=>code!==site.code)})}/>)}</div>}</Section>
   <Section title="Password" note={isNew?undefined:'Leave it empty to keep the present one.'}><Fields><Passwords required={isNew} password={rest} again={again} onPassword={password=>set({password})} onAgain={setAgain}/></Fields></Section>
   <Section title="Function profile" note={user.role===ADMIN?'An administrator can do everything, and gives the others their access.':'Tick what this person may do. A function without a tick does not show in their menu.'}>
    {user.role!==ADMIN&&<div className="sx-grid cw-access" tabIndex={0} role="region" aria-label="Function profile"><table><thead><tr><th>Function</th>{ACTIONS.map(([,label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{access.functions.map(f=><tr key={f.key}><td>{f.label}</td>{ACTIONS.map(([action,label])=><td key={action}>{f.actions.includes(action)&&lets(user!.role,`${f.key}.${action}`)&&<input type="checkbox" aria-label={`${label} ${f.label.toLowerCase()}`} checked={has(`${f.key}.${action}`)} onChange={event=>tick(f.key,action,event.target.checked)}/>}</td>)}</tr>)}</tbody></table></div>}</Section></>}
 </Page>
}
