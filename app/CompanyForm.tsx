// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useState,type FormEvent} from 'react';
import flow from '../lib/kinds.json';
import lists from '../lib/lists.json';
import profile from '../lib/profile.json';
import {api,useLoad,useSave,useSession,wear,type Company} from './api';
import {crumbsOf} from './menu';
import {Fields,Logo,Memo,Message,Page,Section,Choice,Table,Text,Tick} from './parts';

const PREFIXES:[string,string,string][]=[...Object.entries(flow.kinds).map(([key,kind]):[string,string,string]=>[key,kind.title,kind.example]),['entry','Journal entry','ENT']],ACCOUNTS=Object.entries(flow.accounts);
export const NEW:Company={name:'',legalName:'',logo:'',address:'',phone:'',email:'',registrationNumber:'',taxNumber:'',country:'',currency:'',fiscalYearStart:'',prefixes:Object.fromEntries(PREFIXES.map(([key,,example])=>[key,example])),...Object.fromEntries(ACCOUNTS.map(([key])=>[key,''])),...profile.company};
type Branch={code:string;name:string;region:string};

const TABS=['Colour','Contact','On invoices','Branches and money','Number prefixes','Accounts','Email'],MAIL={on:false,host:'',port:587,security:'STARTTLS',user:'',from:'',copy:'',customers:false,people:false};
/** Shrinks the picture so it fits the profile. */
async function picture(file:File):Promise<string>{
 const image=await createImageBitmap(file).catch(()=>{throw new Error('This file is not a picture that can be read')}),scale=Math.min(1,400/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
 const png=canvas.toDataURL('image/png');return png.length<400000?png:canvas.toDataURL('image/jpeg',.85);
}

function CompanyFields({company,onChange,branches,onBranches}:{company:Company;onChange:(company:Company)=>void;/** Only while the company is made. */branches?:Branch[];onBranches?:(branches:Branch[])=>void}){
 const {boot}=useSession(),sites=boot.sites||[],tone=company.tone||'teal',put=(at:number,change:Partial<Branch>)=>onBranches!(branches!.map((one,i)=>i===at?{...one,...change}:one)),cell=(at:number,key:keyof Branch,label:string,limit:number)=><input className="cw-cell cw-words" aria-label={`${label} of branch ${at+1}`} required maxLength={limit} value={branches![at][key]} onChange={event=>put(at,{[key]:key==='code'?event.target.value.toUpperCase():event.target.value})}/>;
 const post={...MAIL,...company.mail},mail=(more:object)=>onChange({...company,mail:{...post,...more}});
 const [problem,setProblem]=useState(''),set=(key:string)=>(value:unknown)=>onChange({...company,[key]:value}),at=(key:string)=>({value:company[key] as string,onChange:set(key)}),prefix=(key:string)=>(value:string)=>onChange({...company,prefixes:{...company.prefixes,[key]:value.toUpperCase()}});
 useEffect(()=>{wear(tone);return()=>wear(boot.company?.tone)},[tone,boot.company?.tone]);
 return <>
  <Section title="Company" home><Fields>
   <Text label="Company name" required limit={80} {...at('name')}/><Text label="Legal name" required limit={120} width={320} {...at('legalName')}/>
   <Text label="Registration number" limit={40} {...at('registrationNumber')}/><Text label="Tax number" limit={40} {...at('taxNumber')}/>
   <div className="cw-logo">{company.logo?<img src={company.logo} alt="Company logo"/>:<span>No logo</span>}
    <label className="sx-pill">{company.logo?'Change logo':'Add logo'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;try{set('logo')(await picture(file));setProblem('')}catch(error){setProblem((error as Error).message)}}}/></label>
    {company.logo&&<button type="button" className="sx-pill" onClick={()=>set('logo')('')}>Remove logo</button>}</div>
  </Fields>{problem&&<Message bad>{problem}</Message>}</Section>
  <Section title="Colour" note="For everyone in the company: the logo of Tote, the side menu, the bars, the buttons and the heads of tables. You see it at once; it counts when you save."><fieldset className="tn" aria-label="Colour">{(lists.tones as [string,string][]).map(([key,name])=><label key={key} data-tone={key}><input type="radio" name="tone" aria-label={name} checked={tone===key} onChange={()=>set('tone')(key)}/><i/><span>{name}</span></label>)}</fieldset></Section>
  <Section title="Contact"><Fields><Text label="Phone" type="tel" limit={40} {...at('phone')}/><Text label="Email" type="email" limit={120} {...at('email')}/><Choice label="Country" required options={lists.countries as [string,string][]} {...at('country')}/><Text label="Website" limit={120} {...at('website')}/><Memo label="Address" limit={300} {...at('address')}/></Fields></Section>
  <Section title="On invoices" note="Printed at the foot of invoices, credit memos and delivery notes. A phone that is empty is left out."><Fields><Text label="Phone for installation" type="tel" limit={40} {...at('installPhone')}/><Text label="Phone for delivery" type="tel" limit={40} {...at('deliveryPhone')}/><Text label="Phone for complaints" type="tel" limit={40} {...at('supportPhone')}/><Memo label="Text at the foot of invoices" limit={1000} {...at('invoiceTerms')}/></Fields></Section>
  <Section title="Branches and money" note={branches?'Each branch has its own warehouse, stock, document numbers and people. The first one is the main branch. You can add more later.':undefined}>
   {branches&&<><Table label="Branches" rows={branches} empty="" onRemove={at=>onBranches!(branches.filter((_,i)=>i!==at))} columns={[{label:'Code',show:(_,at)=>cell(at,'code','Code',5)},{label:'Name',show:(_,at)=>cell(at,'name','Name',80)},{label:'Region',show:(_,at)=>cell(at,'region','Region',40)}]}/><button type="button" className="sx-pill cw-suggest cw-gap" onClick={()=>onBranches!([...branches,{code:'',name:'',region:''}])}>Add branch</button></>}<Fields>
   {!branches&&<Choice label="Main branch" required options={sites.map(site=>[site.code,`${site.name} (${site.code})`])} value={company.site} onChange={site=>onChange({...company,site,siteName:sites.find(one=>one.code===site)?.name||''})}/>}
   <Choice label="Head office" width={240} empty="None: every branch orders from suppliers" help={company.headOffice?'The other branches order from it. Only it orders from suppliers.':undefined} options={(branches||sites).filter(site=>site.code).map(site=>[site.code.toUpperCase(),`${site.name} (${site.code.toUpperCase()})`])} {...at('headOffice')}/>
   <Choice label="Currency" required options={(lists.currencies as [string,string][]).map(([key,name])=>[key,`${key} - ${name}`])} help="Cannot change after the first document" {...at('currency')}/>
   <Text label="Fiscal year start" required limit={5} width={140} placeholder="DD/MM" {...at('fiscalYearStart')}/><Text label="Expiry warning (days)" required number limit={4} width={180} help="Alert this long before goods expire" value={String(company.expiryDays??'')} onChange={set('expiryDays')}/></Fields></Section>
  <Section title="Number prefixes" note="Each document number is the prefix, the branch code and 8 digits. Every prefix must be different.">
   <Fields>{PREFIXES.map(([key,name,example])=><Text key={key} label={name} required limit={5} width={190} placeholder={example} value={company.prefixes[key]??example} onChange={prefix(key)}/>)}</Fields>
   <button type="button" className="sx-pill cw-suggest" onClick={()=>onChange({...company,prefixes:Object.fromEntries(PREFIXES.map(([key,,example])=>[key,company.prefixes[key]||example]))})}>Fill in the examples</button></Section>
  <Section title="Accounts" note="Account numbers from your own accountant. An invoice or payment can only be posted once they are here. They are added to the chart of accounts."><Fields>{ACCOUNTS.map(([key,name])=><Text key={key} label={name} limit={20} help={key==='bankAccount'?"The ledger account, not the bank's own number":key==='cashAccount'?'For what goes through the cash registers':undefined} {...at(key)}/>)}</Fields></Section>
  <Section title="Email" note="An email for each invoice when it is posted. Nothing is sent while this is off. The password of the mail user is not kept here: put it in TOTE_MAIL_PASSWORD on the computer that runs Tote.">
   <Tick label="Send an email for each posted invoice" checked={!!post.on} onChange={on=>mail({on})}/>
   {post.on&&<><Fields><Text label="Mail server" required limit={200} width={280} value={post.host} onChange={host=>mail({host})}/><Text label="Mail port" required number limit={5} width={120} value={String(post.port)} onChange={port=>mail({port})}/><Choice must label="Security" width={180} options={['STARTTLS','TLS','None'].map(one=>[one,one])} value={post.security} onChange={security=>mail({security})}/><Text label="Mail user" limit={200} width={280} value={post.user} onChange={user=>mail({user})}/>
    <Text label="From" required type="email" limit={120} width={280} help="The address the emails come from" value={post.from} onChange={from=>mail({from})}/><Text label="Send to" limit={500} width={400} help="The people of the company who get every invoice, with commas between them" value={post.copy} onChange={copy=>mail({copy})}/></Fields>
    <Tick label="Also send it to the customer" help="Only when the customer has an email address" checked={!!post.customers} onChange={customers=>mail({customers})}/>
    <Tick label="Let people get their notifications by email" help="Each person turns it on, and enters the address, under the bell" checked={!!post.people} onChange={people=>mail({people})}/></>}</Section>
 </>
}

export function Passwords({password,again,onPassword,onAgain,required}:{password:string;again:string;onPassword:(value:string)=>void;onAgain:(value:string)=>void;required?:boolean}){
 return <><Text label="Password" type="password" complete="new-password" required={required} help="At least 10 characters" value={password} onChange={onPassword}/><Text label="Password again" type="password" complete="new-password" required={required||!!password} value={again} onChange={onAgain}/></>
}

/** The first screen of an empty workspace. */
export function CreateCompany(){
 const [company,setCompany]=useState(NEW),[branches,setBranches]=useState<Branch[]>(profile.sites),[person,setPerson]=useState({name:'',username:'',password:''}),[again,setAgain]=useState(''),{error,busy,save,setError}=useSave(),{refresh}=useSession();
 const send=(event:FormEvent)=>{event.preventDefault();if(person.password!==again)return setError('The two passwords are not the same');save(async()=>{await api('setup',{company:{...company,...(company.mail?{mail:{...company.mail,port:String(company.mail.port)}}:{}),site:branches[0]?.code,siteName:branches[0]?.name},sites:branches,categories:profile.categories,administrator:person});await refresh()})};
 return <form onSubmit={send} className="cw-first"><Logo className="cw-tote"/><Page title="Create company" tabs={[...TABS,'Administrator']} notice="Your company profile and its first administrator. You can change the profile later.">
  <CompanyFields company={company} onChange={setCompany} branches={branches} onBranches={setBranches}/>
  <Section title="Administrator" note="This person can do everything, and gives the others their access."><Fields><Text label="Full name" required limit={80} complete="name" value={person.name} onChange={name=>setPerson({...person,name})}/><Text label="User name" required limit={32} complete="username" value={person.username} onChange={username=>setPerson({...person,username:username.toLowerCase()})}/>
   <Passwords required password={person.password} again={again} onPassword={password=>setPerson({...person,password})} onAgain={setAgain}/></Fields></Section>
  {error&&<Message bad>{error}</Message>}<div className="cw-foot"><button className="sx-pill cw-main" disabled={busy}>{busy?'Creating…':'Create company'}</button></div>
 </Page></form>
}

export function CompanyProfile(){
 const {data,error:failed,load}=useLoad<{company:Company}>('company.get'),{refresh,go}=useSession(),[changed,setChanged]=useState<Company|null>(null),[done,setDone]=useState(''),{error,busy,save}=useSave(),company=changed||data?.company;
 const send=()=>save(async()=>{setDone('');await api('company.save',{company:{...changed,...(changed!.mail?{mail:{...changed!.mail,port:String(changed!.mail.port)}}:{})}});await load();setChanged(null);await refresh();setDone('The company profile is saved')});
 return <Page crumbs={crumbsOf('COMPANY')} tabs={TABS} rail={{Save:!!changed&&!busy&&send,Cancel:!!changed&&(()=>setChanged(null))}} title="Company profile" error={failed||error} notice={done} closes>
  {company&&<><CompanyFields company={company} onChange={value=>{setChanged(value);setDone('')}}/>{company.mail?.on&&!changed&&<div className="cw-row"><button type="button" className="sx-pill" disabled={busy} onClick={()=>save(async()=>{setDone('');const {to}=await api('mails.test');setDone(`A test email to ${to} was made. See whether it left under Emails sent.`)})}>Send a test email</button></div>}</>}
 </Page>
}
