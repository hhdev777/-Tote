// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useState} from 'react';
import {api,amount,day,saveCsv,useSave,useSession,type Boot} from './api';
import {crumbsOf} from './menu';
import {Choice,Fields,Group,Page,Section,Text,Tick} from './parts';
import {Report} from './Print';
import {CriteriaWindow,Grid,ledgerFields,ledgerIn,ledgerOwn,NO_LOCAL,Window,type GridColumn,useChosen,yearAgo} from './Inquiry';
import ToteInformationMessage from './ToteInformationMessage';
import './balance.css';

type Figures={opening:string;debit:string;credit:string};
type Line=Figures&{account:string;name:string;currency:string;ledger:Figures;converted?:Figures};
type Found={currency:string;ledger:string;exchange:string;limited:boolean;controls:{code:string;name:string}[];balances:Line[]};
type Criteria={site:string;ledger:string;/** The local currency of the Analytical ledger. */local:string;from:string;to:string;control:string;filter:string;exchange:string;divisor:string;screen:string};
type Column=[label:string,show:(line:Line,exchange:string,ledger:string)=>string,right?:boolean];
const CODE='BALANCES',TITLE='Balance by currency inquiry',iso=()=>new Date().toLocaleDateString('sv-SE');
/** Exact, as the figures come with 4 decimals. */
const whole=(value:string)=>BigInt(value.replace('.','')),ZERO=BigInt(0),shown=(value:bigint)=>{const size=(value<ZERO?-value:value).toString().padStart(5,'0');return (value<ZERO?'-':'')+amount(size.slice(0,-4)+'.'+size.slice(-4),4)};
/** An amount on the side it is on, and nothing where there is none. */
const debit=(value:bigint)=>value>ZERO?shown(value):'',credit=(value:bigint)=>value<ZERO?shown(-value):'',signed=(value:bigint)=>value?shown(value):'';
const sums=(one:Figures)=>{const opening=whole(one.opening),moved=whole(one.debit)-whole(one.credit);return {opening,moved,closing:opening+moved}};
/** One set of amounts: before the dates, in them, and after them. */
const set=(of:(line:Line)=>Figures|undefined,names:string[]):Column[]=>{
 const shows:((one:Figures)=>string)[]=[one=>debit(sums(one).opening),one=>credit(sums(one).opening),one=>signed(sums(one).opening),one=>signed(whole(one.debit)),one=>signed(whole(one.credit)),one=>debit(sums(one).moved),one=>credit(sums(one).moved),one=>signed(sums(one).moved),one=>debit(sums(one).closing),one=>credit(sums(one).closing),one=>signed(sums(one).closing)];
 return names.flatMap((label,at):Column[]=>label?[[label,line=>{const one=of(line);return one?shows[at](one):''},true]]:[]);
};
const NAMES:Column[]=[['Account',line=>line.account],['Description',line=>line.name],['Currency',line=>line.currency]];
const ACCOUNT=set(line=>line,['Beginning debit balance','Beginning credit balance','','Debit','Credit','Debit balance','Credit balance','','Ending debit balance','Ending credit balance','']);
const CONVERTED:Column[]=[['Currency (conv)',(line,exchange)=>line.converted?exchange:''],...set(line=>line.converted,['Beginning debit bal. (conv)','Beginning credit bal. (conv)','Begin. progressive bal. (conv)','Debit (conv)','Credit (conv)','Debit balance (conv)','Credit balance (conv)','Progressive balance (conv)','Ending debit bal.(conv)','Ending credit bal.(conv)','Ending progressive bal. (conv)'])];
const LEDGER:Column[]=[['Ledger currency',(_,__,ledger)=>ledger],...set(line=>line.ledger,['Ledger beginning debit balance','Ledger beginning credit balance','Ledger begin. progressive bal.','Ledger debit','Ledger credit','Ledger debit balance','Ledger credit balance','Ledger progressive balance','Ledger ending debit balance','Ledger ending credit balance','Ledger ending progressive bal.'])];
const SCREENS:[string,string][]=[['CNV','CNV Currency balance / conversion'],['LED','LED Currency balance / ledger']];
/** The balance of every account by currency, in the order and the words people know it by. An account opens its entries. */
export default function BalanceInquiry(){
 const {boot,can,go,params,picked}=useSession(),company=boot.company!,sites=boot.sites!.filter(one=>!picked.length||picked.includes(one.code)),first:Criteria={site:'',ledger:ledgerOwn(boot).ledgerType,local:ledgerIn(boot,'Analytical',''),from:yearAgo(),to:iso(),control:'',filter:'',exchange:'',divisor:'0',screen:''},keys=Object.keys(first) as (keyof Criteria)[];
 const [criteria,setCriteria]=useState<Criteria>(()=>({...first,...Object.fromEntries(keys.filter(key=>key!=='screen'&&params.has(key)).map(key=>[key,params.get(key)!])),screen:params.get('code')||''})),[found,setFound]=useState<(Found&{asked:Criteria})|null>(null),{error,busy,save,setError}=useSave();
 const [draft,setDraft]=useState<Criteria|null>(null),[said,setSaid]=useState(false),[view,setView]=useState<Line|null>(null);
 const search=(asked=criteria,pressed=true)=>save(async()=>{const {site,ledger:type,local,screen:_,...rest}=asked,ledger=ledgerIn(boot,type,local);if(!ledger)throw new Error(NO_LOCAL);const got:Found=await api('balances.currency',{...rest,ledger,divisor:rest.divisor.trim()||'0',...(site?{sites:[site]}:{})}).catch(problem=>{setFound(null);throw problem});setFound({...got,asked});setSaid(pressed&&got.limited)});
 const site=sites.some(one=>one.code===criteria.site)?criteria.site:'';useEffect(()=>{search({...criteria,site},false)},[picked.join()]);
 const {from,to,ledger:type,local}=criteria;useChosen({site,from,to,ledger:type,local},found?.asked,busy,()=>{if(criteria.from&&criteria.to)search({...criteria,site},false)});
 const asked=found?.asked,columns=[...NAMES,...ACCOUNT,...(asked?.screen==='LED'?[]:CONVERTED),...(asked?.screen==='CNV'?[]:LEDGER)],rows=found?.balances||[],text=(column:Column,line:Line)=>column[1](line,found!.exchange,found!.ledger),currencies=[company.currency,...(boot.rates||[]).filter(one=>one.rate).map(one=>one.code)].map((one):[string,string]=>[one,one]);
 /** The entries behind an account, with what is chosen now, in the exchange currency or else the currency of the line. The way back finds the same search again. */
 const open=(line:Line)=>{const filled=(rest:Record<string,string>)=>Object.fromEntries(Object.entries(rest).filter(one=>one[1]));const now={...criteria,site};history.replaceState(history.state,'','?'+new URLSearchParams({...now,screen:CODE,...(now.screen?{code:now.screen}:{})}));go('ACCOUNT_INQUIRY',filled({account:line.account,ledgerType:now.ledger,local:now.local,site:now.site,currency:now.exchange?now.exchange===company.currency?'':now.exchange:line.currency!==company.currency&&currencies.some(one=>one[0]===line.currency)?line.currency:'',from:now.from,to:now.to}),true)};
 const fields=(now:Criteria,change:(next:Criteria)=>void)=>{const put=(key:keyof Criteria)=>(value:string)=>change({...now,[key]:value}),ledger=ledgerFields(boot,now.ledger,now.local,({type=now.ledger,local=now.local})=>change({...now,ledger:type,local}));return {
  company:<Text label="Company" width={200} value={company.name}/>,site:<Choice label="Site" width={170} empty="All" options={sites.map(one=>[one.code,`${one.code} ${one.name}`])} value={now.site} onChange={put('site')}/>,ledger:<>{ledger.type}{ledger.currency}</>,
  from:<Text label="Start date" type="date" width={165} value={now.from} onChange={put('from')}/>,to:<Text label="End date" type="date" width={165} value={now.to} onChange={put('to')}/>,chart:<Text label="Chart of accounts" width={200} value={`${company.name}`}/>,
  control:<Choice label="Control" width={220} empty="All" options={[...(found?.controls||[]).map((one):[string,string]=>[one.code,`${one.code} ${one.name}`]),...(now.control&&!found?.controls.some(one=>one.code===now.control)?[[now.control,now.control] as [string,string]]:[])]} value={now.control} onChange={put('control')}/>,
  filter:<Text label="Filter" width={150} limit={20} help="Starts with, or * for any part" value={now.filter} onChange={put('filter')}/>,exchange:<Choice label="Exchange currency" width={165} options={currencies} value={now.exchange} onChange={put('exchange')}/>,divisor:<Text label="Divisor" number width={110} limit={9} value={now.divisor} onChange={put('divisor')}/>,
  screen:<Choice label="Screen code" width={260} empty="Both" options={SCREENS} value={now.screen} onChange={put('screen')}/>}};
 const main=fields(criteria,setCriteria),extra=draft&&fields(draft,setDraft),printed=[...(found&&found.ledger!==found.currency&&!asked?.exchange&&asked?.screen!=='CNV'?[NAMES[0],NAMES[1],...LEDGER.filter(([label])=>!/rog/.test(label))]:[...NAMES,...(asked?.exchange&&asked.screen!=='LED'?CONVERTED.filter(([label])=>!/^Currency|rogressive|^(Debit|Credit) balance/.test(label)):ACCOUNT)])];
 return <Page crumbs={crumbsOf(CODE)} title={TITLE} error={error} notice={found?.limited?'Your results are limited to the branches you have access to.':undefined} closes buttons={[{label:'Search',main:true,off:busy,run:()=>search()},{label:'Criteria',run:()=>{setError('');setDraft(criteria)}}]} tabs={['Balance by currency']} rail={{Refresh:()=>search(),Print:!!rows.length&&(()=>window.print()),Export:rows.length>0&&(()=>saveCsv(TITLE,[columns.map(one=>one[0]),...rows.map(line=>columns.map(one=>text(one,line)))]))}}>
  {found&&<Report title={TITLE} asked={[['Company',company.legalName],['Site',asked!.site||(picked.length?sites.map(one=>one.name).join(', '):'All')],['Ledger type',asked!.ledger],['Ledger currency',found.ledger],['Start date',day(asked!.from)],['End date',day(asked!.to)],...([['Control',asked!.control],['Filter',asked!.filter],['Exchange currency',asked!.exchange],['Divisor',Number(asked!.divisor)?asked!.divisor:'']] as [string,string][]).filter(one=>one[1])]} heads={printed.map(one=>[one[0],!!one[2]])} rows={rows.map(line=>printed.map(one=>text(one,line)))}/>}
  <Section title="Criteria" home brief={(asked?[asked.site||'All branches',`${asked.ledger} ${found!.ledger}`,`${day(asked.from)} to ${day(asked.to)}`,asked.control,asked.filter,asked.exchange]:[]).filter(Boolean).join(' · ')}><form className="bb-criteria" onSubmit={event=>{event.preventDefault();search()}}>
   <Group title="Selection"><Fields>{main.company}{main.site}{main.ledger}{main.from}{main.to}</Fields></Group>
   <Group title="Other criteria"><Fields>{main.chart}{main.control}{main.filter}{main.exchange}{main.divisor}</Fields></Group><button hidden>Search</button></form></Section>
  <Section title="Balance by currency"><Group title="Details">{<Grid<Line> empty={found?undefined:busy?'Loading…':'Press Search.'} label={TITLE} kind="balance" columns={columns.map((one):GridColumn<Line>=>[one[0],line=>text(one,line),one[2]])} rows={rows} total={rows.length} start={1000} items={line=>[['Popup view',()=>setView(line)],...(can('entries.view')?[['Account',()=>open(line)] as [string,()=>void]]:[])]} cell={(one,line)=>one[0]==='Account'&&can('entries.view')?<button type="button" onClick={()=>open(line)}>{line.account}</button>:one[1](line)}/>}</Group></Section>
  {said&&<ToteInformationMessage title="Information message" message="Your results are limited to the branches you have access to." onClose={()=>setSaid(false)}/>}
  {view&&<Window title={`${view.account} ${view.name}`} onClose={()=>setView(null)}><dl className="bb-view">{columns.map(one=><div key={one[0]}><dt>{one[0]}</dt><dd>{text(one,view)||'–'}</dd></div>)}</dl></Window>}
  {draft&&extra&&<CriteriaWindow title={TITLE} kept="memos" first={first} draft={draft} onDraft={setDraft} error={error} onClose={()=>setDraft(null)} onOk={()=>{if(!draft.from||!draft.to||draft.from>draft.to){setError('The start date must be on or before the end date.');return}setCriteria(draft);setDraft(null);search(draft)}}>
   <h3>Balance by currency</h3><Group title="Selection"><Fields>{extra.company}{extra.site}{extra.ledger}{extra.from}{extra.to}</Fields><div className="bb-flags"><Tick label="Carryforwards" checked off onChange={()=>{}} help="Always in the beginning balance"/><Tick label="Closing" checked={false} off onChange={()=>{}} help="Closing a period makes no entries here"/><Tick label="Off-balance-sheet" checked={false} off onChange={()=>{}} help="There are no such accounts here"/></div></Group><Group title="Display"><Fields>{extra.exchange}{extra.screen}</Fields></Group></CriteriaWindow>}
 </Page>
}
