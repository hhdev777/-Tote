'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Alerts from './Alerts';
import {api,pickSites,SessionContext,type Boot} from './api';
import Ceo from './Ceo';
import {CompanyProfile,CreateCompany} from './CompanyForm';
import Counts from './Counts';
import Documents,{DOCUMENTS} from './Documents';
import Inquiries,{INQUIRIES,Journal} from './Inquiries';
import ItemList from './ItemList';
import Margins from './Margins';
import {linksOf,Menu,menuFor} from './menu';
import {Message,Page} from './parts';
import {ADMIN,ChangePassword,SignIn,Users} from './People';
import Periods from './Periods';
import Pick from './Pick';
import Records from './Records';
import {ToteGo} from './ToteCrumbs';
import {Menu as MenuIcon} from './ToteIcons';
import ToteNavigation from './ToteNavigation';
import './tote-screen.css';
import './tote-popup.css';
import './tote-profile.css';
import './tote-lock.css';
import './company.css';

const TABLES:Record<string,string>={CUSTOMERS:'customers',SUPPLIERS:'suppliers',PRODUCTS:'products',TAXES:'taxes',TAX_RULES:'rules',ACCOUNTS:'accounts',CATEGORIES:'categories',BRANDS:'brands',CURRENCIES:'currencies',BRANCHES:'sites',PAYMENT_TERMS:'terms',PRICE_LISTS:'prices'};
const query=()=>new URLSearchParams(location.search);
export default function Workspace(){
 const [boot,setBoot]=useState<Boot|null>(null),[failed,setFailed]=useState(''),[params,setParams]=useState(()=>new URLSearchParams()),[nav,setNav]=useState(false),[picked,setPicked]=useState<string[]>([]);
 const refresh=useCallback(async()=>{try{const got:Boot=await api('boot'),kept=((got.prefs?.sites||[]) as string[]).filter(code=>got.sites?.some(site=>site.code===code));pickSites(kept);setPicked(kept);setBoot(got);setFailed('')}catch(error){setFailed((error as Error).message)}},[]);
 useEffect(()=>{setParams(query());refresh();const back=()=>setParams(query());addEventListener('popstate',back);return()=>removeEventListener('popstate',back)},[refresh]);
 const go=useCallback((code:string,rest:Record<string,string>={})=>{const next=new URLSearchParams(code==='HOME'?{}:{screen:code,...rest});history.pushState(null,'',next.size?'?'+next:'/');setParams(next);setNav(false)},[]);
 const user=boot?.user,admin=user?.role===ADMIN,can=useCallback((permission:string)=>admin||!!user?.permissions.includes(permission),[admin,user]);
 const menu=useMemo(()=>menuFor(item=>item.needs==='admin'?admin:can(item.needs!)),[admin,can]),links=useMemo(()=>linksOf(menu),[menu]);
 useEffect(()=>{if(boot?.company?.name)document.title=`${boot.company.name} - Tote`},[boot]);
 if(!boot)return <div className="application">{failed&&<Message bad>{failed} <button type="button" className="sx-pill" onClick={refresh}>Try again</button></Message>}</div>;
 const code=params.get('screen')||'HOME',link=links.find(item=>item.code===code),kind=Object.keys(DOCUMENTS).find(key=>DOCUMENTS[key].code===code),table=TABLES[code];
 const screen=code==='HOME'?<Home/>:code==='PASSWORD'?<ChangePassword/>:!link?<Page crumbs={['All']} title="Not available" onClose={()=>go('HOME')}><Message>You are not authorised to open this function. Ask an administrator for access.</Message></Page>
  :kind==='count'?<Counts/>:code==='PERIODS'?<Periods/>:kind?<Documents key={code} kind={kind}/>:table?<Records key={code} table={table} code={code}/>:INQUIRIES[code]?<Inquiries key={code} code={code}/>:code==='CEO'?<Ceo/>:code==='MARGINS'?<Margins/>:code==='ITEM_LIST'?<ItemList/>:code==='JOURNAL'?<Journal/>:code==='COMPANY'?<CompanyProfile/>:<Users/>;
 function Home(){return <Page title={boot!.company!.name}><div className="cw-home">{menu.map(area=>{const own=area.groups.flatMap(group=>group.columns.flat()).flatMap(item=>item.children||[item]);return own.length?<section className="sf-section" key={area.id}><header className="sf-head"><h2 title={area.label}>{area.label}</h2></header>{own.map(item=><button type="button" key={item.id} onClick={()=>go(item.code!)}>{item.label}</button>)}</section>:null})}{!links.length&&<Message>You have no access yet. Ask an administrator.</Message>}</div></Page>}
 const choose=(sites:string[])=>{pickSites(sites);setPicked(sites);api('prefs.save',{key:'sites',value:sites}).catch(()=>{})};
 async function leave(){try{await api('signout')}finally{history.replaceState(null,'','/');setParams(new URLSearchParams());await refresh()}}
 return <SessionContext.Provider value={{boot,can,go,params,picked,refresh}}><Menu.Provider value={menu}><ToteGo.Provider value={go}><div className={'application'+(boot.state==='ready'?'':' cw-out')}>
  {boot.state==='setup'?<CreateCompany/>:boot.state==='signin'?<SignIn/>:<>
   <nav className="tote-bookmarks" aria-label="Functions">{links.map(item=><button type="button" key={item.id} aria-current={item.code===code?'page':undefined} onClick={()=>go(item.code!)}>{item.label}</button>)}</nav>
   <header className="tote-profile-row cw-bar"><button type="button" className="cw-brand" title={boot.company!.name} onClick={()=>go('HOME')}><img src="/assets/tote-logo.png" alt="Tote"/><b>{boot.company!.name}</b></button>
    {boot.sites!.length>1&&<Pick className="cw-sites" label="Branch" all="All branches" options={boot.sites!.map(site=>({value:site.code,label:`${site.name} (${site.code})`}))} picked={picked} onPick={choose}/>}
    <span className="cw-who" title={`${user!.name}, ${user!.role}`}><b>{user!.name}</b><small>{user!.role}</small></span>
    <button type="button" className="cw-word" onClick={()=>go('PASSWORD')}>Password</button><button type="button" className="cw-word" onClick={leave}>Sign out</button>
    <Alerts/>
    <button type="button" className="tote-profile-icon" aria-label="Open navigation menu" title="Menu" onClick={()=>setNav(true)}><MenuIcon size={22}/></button></header>
   <div className="cw-screen">{screen}</div>{nav&&links.length>0&&<ToteNavigation currentCode={code} onNavigate={go} onClose={()=>setNav(false)}/>}</>}
 </div></ToteGo.Provider></Menu.Provider></SessionContext.Provider>
}
