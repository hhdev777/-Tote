// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import profile from '../lib/profile.json';
import {useSession} from './api';
import Detail,{type Step} from './Detail';
import {PrintTop} from './Print';
import {crumbsOf} from './menu';
import {Currency} from './Money';
import {Choice,Fields,Page,Section,Text} from './parts';
const today=()=>new Date().toLocaleDateString('sv-SE');
/** Sales less what the goods cost, by region, brand, item and the rest. */
export default function Margins(){
 const {go}=useSession(),[from,setFrom]=useState(today().slice(0,5)+'01-01'),[to,setTo]=useState(today()),[group,setGroup]=useState(''),first=(more:Partial<Step>={}):Step=>({name:group||'All sales',filters:group?{group:[group]}:{},from,to,by:'region',...more}),[steps,setSteps]=useState<Step[]>([first()]);
 const start=(more:Partial<Step>)=>setSteps([first({by:steps[0].by,...more})]),okay=from&&to&&from<=to;
 return <Page crumbs={crumbsOf('MARGINS')} title="Margins" onClose={()=>go('HOME')} rail={{Print:()=>window.print()}}>
  <PrintTop title="Margins" wide/>
  <Section title="Criteria" note="The margin is the sales price without tax, less the average cost of the goods in their branch on the day they were invoiced."><Fields><Text label="Start date" type="date" width={180} value={from} onChange={value=>{setFrom(value);if(value&&value<=to)start({from:value})}}/><Text label="End date" type="date" width={180} value={to} onChange={value=>{setTo(value);if(value&&from<=value)start({to:value})}}/><Choice label="Group" width={200} empty="All" options={profile.groups.map(one=>[one,one])} value={group} onChange={value=>{setGroup(value);start({name:value||'All sales',filters:value?{group:[value]}:{}})}}/></Fields>{!okay&&<p className="cw-note">The start date must be before the end date.</p>}</Section>
  <Section title="Margins"><div className="cw-row"><Currency/></div><Detail margins steps={steps} onSteps={setSteps}/></Section></Page>
}
