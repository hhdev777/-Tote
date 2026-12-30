// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {api,useSave,useSession} from './api';
import {crumbsOf} from './menu';
import {Fields,Page,Section,Text} from './parts';

const WHAT:[string,string,string,string][]=[
 ['documents','Clear the documents','Every quote, order, delivery, return, invoice, payment, expense, cash register, stock movement and journal, the stock itself, the sales figures, the emails and the alerts. Numbers start again from 1.','The company profile, users and their access, branches, products, customers, suppliers, prices, accounts, taxes, currencies and rates.'],
 ['all','Clear everything','All of the above, and also the company, every user and link, products, customers, suppliers and all other records. You then create the company again, with a new administrator.','Nothing.']];
/** Starts fresh. A copy of everything is made first, on the computer that runs the app. */
export default function Fresh(){
 const {go,boot,refresh}=useSession(),[what,setWhat]=useState('documents'),[name,setName]=useState(''),[password,setPassword]=useState(''),[done,setDone]=useState(''),[over,setOver]=useState(false),{error,busy,save}=useSave(),[,label,goes,stays]=WHAT.find(one=>one[0]===what)!;
 const clear=()=>save(async()=>{setDone('');const {copy}=await api('clear',{what,name,password});setPassword('');setName('');if(what==='all'){setOver(true);setDone(`Everything is cleared. The copy is here: ${copy}`);return}await refresh();setDone(`The documents are cleared. The copy is here: ${copy}`)});
 return <Page crumbs={crumbsOf('CLEAR')} title="Clear the data" error={error} notice={done} onClose={over?undefined:()=>go('HOME')}>{over?<button type="button" className="sx-pill cw-main" onClick={()=>{go('HOME');refresh()}}>Create the company</button>:<>
  <Section title="What to clear"><div className="fr-choices" role="radiogroup" aria-label="What to clear">{WHAT.map(([key,text])=><label key={key}><input type="radio" name="what" checked={what===key} onChange={()=>{setWhat(key);setDone('')}}/><span>{text}</span></label>)}</div>
   <dl className="fr-list"><dt>Goes</dt><dd>{goes}</dd><dt>Stays</dt><dd>{stays}</dd><dt>Copy</dt><dd>A copy of everything as it is now is made and checked first. It stays on the computer that runs Tote.</dd></dl></Section>
  <Section title="Confirm" note="Others who are working now lose what they have not saved. This cannot be undone in the app; the copy is the only way back."><form autoComplete="off" onSubmit={event=>{event.preventDefault();clear()}}><Fields>
   <Text label="Name of the company" required width={360} help={`Type: ${boot.company!.name}`} value={name} onChange={setName}/><Text label="Your password" required type="password" width={280} complete="current-password" value={password} onChange={setPassword}/></Fields>
   <button className="sx-pill fr-danger" disabled={busy||name.trim()!==boot.company!.name||!password}>{busy?'Clearing…':label}</button></form></Section></>}</Page>
}
