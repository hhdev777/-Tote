// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useCallback,useEffect,useMemo,useState,type ReactNode,useRef} from 'react';
import Alerts from './Alerts';
import {forget} from './device';
import {roleOf,api,leaving,look as lookAt,looking,pickSites,SessionContext,stopLooking,wear,type Boot} from './api';
import Bank from './Bank';
import AccountInquiry from './Account';
import BalanceInquiry from './Balance';
import Board from './Board';
import {CashierReport,Expenses,Mails,Registers} from './Cash';
import Ceo from './Ceo';
import {CompanyProfile,CreateCompany} from './CompanyForm';
import Counts from './Counts';
import CustomerMap from './CustomerMap';
import Documents,{DOCUMENTS} from './Documents';
import Dashboard,{AREAS} from './Dashboard';
import Fresh from './Fresh';
import Hub from './Hub';
import Inquiries,{INQUIRIES,Journal} from './Inquiries';
import Lists,{LISTS} from './Lists';
import ItemList from './ItemList';
import Restock from './Restock';
import Home from './Home';
import Manager from './Manager';
import Margins from './Margins';
import {MarksProvider,StarMenu,Toolbar,useMarks} from './marks';
import Learn from './Learn';
import Links from './Links';
import {linksOf,Menu,menuFor} from './menu';
import {Moves,Screen} from './Moves';
import {Logo,Message,Page} from './parts';
import ToteInformationMessage from './ToteInformationMessage';
import {ADMIN,Profile,SignIn,Users} from './People';
import Overview from './Overview';
import Periods from './Periods';
import Pick from './Pick';
import Rail from './Rail';
import Records from './Records';
import {ToteGo} from './ToteCrumbs';
import {Menu as MenuIcon} from './ToteIcons';
import Queries from './Queries';
import ToteNavigation from './ToteNavigation';
import Update from './Update';
import UserLog from './UserLog';
import Watch from './Watch';
import './tote-screen.css';
import './tote-popup.css';
import './tote-profile.css';
import './tote-lock.css';
import './company.css';
import './theme.css';

const TABLES:Record<string,string>={CUSTOMERS:'customers',SUPPLIERS:'suppliers',PRODUCTS:'products',TAXES:'taxes',TAX_RULES:'rules',ACCOUNTS:'accounts',CATEGORIES:'categories',BRANDS:'brands',CURRENCIES:'currencies',BRANCHES:'sites',PAYMENT_TERMS:'terms',PRICE_LISTS:'prices'};
const query=()=>new URLSearchParams(location.search);
/** The frame around everything. Without the toolbar the header is lower. */
function Shell({out,children}:{out:boolean;children:ReactNode}){const {bar}=useMarks();return <div className={'application'+(out?' cw-out':'')+(bar||out?'':' cw-nobar')}>{children}</div>}
export default function Workspace(){
 const [boot,setBoot]=useState<Boot|null>(null),[failed,setFailed]=useState(''),[params,setParams]=useState(()=>new URLSearchParams()),[nav,setNav]=useState(false),[picked,setPicked]=useState<string[]>([]),[money,setMoney]=useState(''),[ended,setEnded]=useState(''),[held,setHeld]=useState<(()=>void)|null>(null),here=useRef('');
 const refresh=useCallback(async()=>{try{const got:Boot=await api('boot').catch(problem=>{if(!looking()||!problem.status)throw problem;stopLooking();return api('boot')}),kept=(got.user?.role===ADMIN?[]:(got.prefs?.sites||[]) as string[]).filter(code=>got.sites?.some(site=>site.code===code));if(got.state!=='ready')stopLooking();pickSites(kept);setPicked(kept);setMoney(got.prefs?.home?.currency||'');setBoot(got);setFailed('')}catch(error){setFailed((error as Error).message)}},[]);
 useEffect(()=>{
  const link=/^#link=([0-9a-f]{64})$/.exec(location.hash)?.[1];if(link){stopLooking();history.replaceState(null,'',location.pathname)} // The link does not stay in the address bar
  setParams(query());here.current=location.href;(link?api('signin.link',{link,remember:true}).catch(problem=>setEnded((problem as Error).message)):Promise.resolve()).then(refresh);const back=()=>{if(!leaving.ask){setParams(query());here.current=location.href;return}const to=location.search,was=here.current;history.pushState(null,'',was);setHeld(()=>()=>{history.pushState(null,'',to||'/');here.current=location.href;setParams(query())})},stay=(event:BeforeUnloadEvent)=>{if(leaving.ask)event.preventDefault()},shut=(event:Event)=>{setBoot(null);setFailed((event as CustomEvent).detail)};addEventListener('tote-vpn',shut);addEventListener('popstate',back);addEventListener('beforeunload',stay);addEventListener('tote-rates',refresh);return()=>{removeEventListener('tote-vpn',shut);removeEventListener('popstate',back);removeEventListener('beforeunload',stay);removeEventListener('tote-rates',refresh)}},[refresh]);
 const travel=useCallback((code:string,rest:Record<string,string>={},down=code!==(query().get('screen')||'HOME')&&code!=='HOME'&&Object.keys(rest).length>0)=>{const held=Number(history.state?.down)||0,steps=down?1:held&&code===query().get('screen')?held+1:0; // Opened with something to show is opened from a line; the menus open a page alone
  const next=new URLSearchParams({...(code==='HOME'?{}:{screen:code}),...rest});history.pushState(steps?{down:steps}:null,'',next.size?'?'+next:'/');here.current=location.href;setParams(next);setNav(false);},[]);
 const go=useCallback((...to:Parameters<typeof travel>)=>{if(leaving.ask){setNav(false);setHeld(()=>()=>travel(...to))}else travel(...to)},[travel]);
 const user=boot?.user,admin=user?.role===ADMIN,can=useCallback((permission:string)=>admin||!!user?.permissions.includes(permission),[admin,user]);
 const all=useMemo(()=>menuFor(item=>!(item.staff&&admin)&&(item.needs==='everyone'&&!!user?.permissions.length||(item.needs==='owner'?boot?.owner===true:item.needs==='admin'?admin:item.needs!.split('|').some(can)))),[admin,can,boot?.owner]),menu=useMemo(()=>{const mine=new Set(linksOf(all).map(item=>item.id));return menuFor(item=>!item.off&&mine.has(item.id))},[all]),links=useMemo(()=>linksOf(menu),[menu]);
 useEffect(()=>wear(boot?.prefs?.tone),[boot]);
 useEffect(()=>{if(boot?.company?.name)document.title=`${boot.company.name} - Tote`},[boot]);
 if(!boot)return <div className="application">{failed&&<Message bad>{failed} <button type="button" className="sx-pill" onClick={refresh}>Try again</button></Message>}</div>;
 const asked=params.get('screen')||'HOME',code=asked==='BRIEF'?'OVERVIEW':asked==='HOME'&&params.get('page')==='today'&&links.some(item=>item.code==='TODAY')?'TODAY':asked/* The weekly brief is in the overview; its old links still open */,link=linksOf(all).find(item=>item.code===code),kind=Object.keys(DOCUMENTS).find(key=>DOCUMENTS[key].code===code),table=TABLES[code];
 const screen=code==='HOME'?<Manager/>:code==='PROFILE'||code==='PASSWORD'?<Profile/>:!link?<Page crumbs={['All']} title="Not available" closes><Message>You are not authorised to open this function. Ask an administrator for access.</Message></Page>
  :kind==='count'?<Counts/>:kind==='expense'?<Expenses/>:kind==='register'?<Registers/>:code==='CASHIERS'?<CashierReport/>:code==='CUSTOMER_HUB'?<Hub/>:code==='EMAILS'?<Mails/>:code==='PERIODS'?<Periods/>:kind?<Documents key={code} kind={kind}/>:table?<Records key={code} table={table} code={code}/>:code==='BALANCES'?<BalanceInquiry/>:code==='ACCOUNT_INQUIRY'?<AccountInquiry key={params.toString()}/>:LISTS[code]?<Lists key={code} code={code}/>:INQUIRIES[code]?<Inquiries key={code==='CASH_CUSTOMER'||code==='RECONCILIATION'?params.toString():code} code={code}/>:code==='BANK_RECEIPTS'||code==='BANK_PAYMENTS'?<Bank key={code} way={code==='BANK_PAYMENTS'?'out':'in'}/>:code==='BOARD'?<Board/>:code==='OVERVIEW'?<Overview/>:code==='TODAY'?<Home/>:code==='MAP'?<CustomerMap/>:code==='CEO'?<Ceo/>:code==='MARGINS'?<Margins/>:code==='ITEM_LIST'?<ItemList/>:code==='REQUEST_NEW'?<Restock/>:code==='JOURNAL'?<Journal/>:code==='QUERIES'?<Queries key={params.get('number')||params.get('new')||''}/>:code==='COMPANY'?<CompanyProfile/>:AREAS[code]?<Dashboard key={code} code={code}/>:code==='USER_LOG'?<UserLog/>:code==='LINKS'?<Links/>:code==='CLEAR'?<Fresh/>:<Users/>;
 const look=(currency:string)=>{setMoney(currency);api('prefs.save',{key:'home',value:{currency}}).catch(()=>{})};
 const choose=(sites:string[])=>{pickSites(sites);setPicked(sites);api('prefs.save',{key:'sites',value:sites}).catch(()=>{})};
 const close=()=>{const steps=Number(history.state?.down)||0,out=()=>{if(steps)history.go(-steps);else travel('HOME')};if(leaving.ask)setHeld(()=>out);else out()};
 async function leave(){if(boot!.looking)return lookAt();try{await forget();await api('signout')}finally{history.replaceState(null,'','/');setParams(new URLSearchParams());await refresh()}}
 return <SessionContext.Provider value={{boot,can,go,close,params,picked,refresh,leave,money,setMoney:look}}><Menu.Provider value={menu}><ToteGo.Provider value={go}><Moves boot={boot}><MarksProvider boot={boot} links={links}><Shell out={boot.state!=='ready'}>{held&&<ToteInformationMessage title="Delivery note not printed" message={leaving.ask} ask="Close without printing" onClose={reason=>{setHeld(null);if(reason==='ok'){leaving.ask='';held()}}}/>}<Update/>{boot.state==='ready'&&<Watch screen={code}/>}
  {boot.state==='setup'?<CreateCompany/>:boot.state==='signin'?<SignIn ended={ended}/>:<>
   <Toolbar code={code} go={go}/>
   <header className="tote-profile-row cw-bar"><button type="button" className="cw-brand" title={boot.company!.name} onClick={()=>go('HOME')}><Logo/><b>{boot.company!.name}</b></button>
    {!admin&&boot.sites!.length>1&&<Pick className="cw-sites" label="Branch" all="All branches" options={boot.sites!.map(site=>({value:site.code,label:`${site.name} (${site.code})`}))} picked={picked} onPick={choose}/>}
    <button type="button" className="cw-who" title={`${user!.name}, ${user!.username}, ${roleOf(user!,boot.owner)}: your profile`} onClick={()=>go('PROFILE')}><b>{user!.name}</b><small>{boot.looking&&'Viewing: '}{user!.username} · {roleOf(user!,boot.owner)}</small></button>
    {/* One signs out in the profile. Without any function there is no menu, so on a phone no way to it */}
    {(boot.looking||!links.length)&&<button type="button" className={'cw-word'+(boot.looking?' cw-stop':'')} onClick={leave}>{boot.looking?'Stop viewing':'Sign out'}</button>}
    <StarMenu code={code} go={go}/><Alerts/>{boot.state==='ready'&&<Learn key={user!.id} code={code}/>}
    <button type="button" className="tote-profile-icon" aria-label="Open navigation menu" title="Menu" onClick={()=>setNav(true)}><MenuIcon size={22}/></button></header>
   <div className="cw-body">{links.length>0&&<Rail code={code} onAll={()=>setNav(true)}/>}<Screen code={code}>{screen}</Screen></div>{nav&&links.length>0&&<ToteNavigation currentCode={code} onNavigate={go} onClose={()=>setNav(false)}/>}</>}
 </Shell></MarksProvider></Moves></ToteGo.Provider></Menu.Provider></SessionContext.Provider>
}
