// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
// Help and training: lessons for the work of each role, shown step by step on the real screens, and what someone may do on the screen that is open.
// A lesson only opens screens and explains them. The page cannot be pressed meanwhile, so nothing is made or changed by it.
import {driver,type Driver,type DriveStep} from 'driver.js';
import 'driver.js/dist/driver.css';
import {AnimatePresence} from 'motion/react';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import all from '../lib/lessons.json';
import access from '../lib/permissions.json';
import {api,useSession} from './api';
import {linksOf,useMenu} from './menu';
import {m,rise,useStill} from './Moves';
import {ADMIN} from './People';
import {Check,HelpCircle,X} from './ToteIcons';
import './learn.css';

type Step={go:string;at:string;title:string;text:string;needs?:string;/** Shown with the first paper that waits filled in. It is an example: nothing is saved. */pick?:boolean};
type Lesson={id:string;title:string;text:string;needs?:string;steps:Step[]};
type Kept={done?:string[];/** Not offered any more when signing in. */quiet?:boolean;still?:boolean};
const LESSONS=all.lessons as Lesson[],ROLES=all.roles as Record<string,string[]>,WAIT=5000,LATER='tote-learn-later';
const DOES:Record<string,string>={view:'see',create:'create',modify:'change',delete:'delete',validate:'validate',post:'post'};
const pause=(time:number)=>new Promise(done=>setTimeout(done,time)),seen=(element?:Element|null)=>{if(!element)return undefined;const box=element.getBoundingClientRect();return box.width>0&&box.height>0?element:undefined};
/** Finds "field:Customer", "section:Lines" or what a style rule names, if it shows. */
function find(at:string):Element|undefined{
 const cut=at.indexOf(':'),kind=at.slice(0,cut),name=at.slice(cut+1);
 if(kind==='field')return seen([...document.querySelectorAll('.sf-label>span:first-child')].find(element=>element.textContent?.trim()===name)?.closest('.sf-field'));
 return kind==='section'?seen(document.getElementById('section-'+name.replace(/\W+/g,'-'))):[...document.querySelectorAll(at)].find(element=>seen(element));
}
/** Waits until it is there and stays where it is. */
async function settled(at:string){let last:Element|undefined,top=NaN;for(const end=Date.now()+WAIT;Date.now()<end;){const now=find(at),place=now?.getBoundingClientRect().top;if(now&&now===last&&place===top)return now;last=now;top=place??NaN;await pause(90)}return undefined}
const same=(where:string)=>{const now=new URLSearchParams(location.search),[code,rest='']=where.split('?'),wanted=new URLSearchParams(rest);if(code!=='HOME')wanted.set('screen',code);now.delete('from');now.sort();wanted.sort();return now.toString()===wanted.toString()};

/** The question mark at the top, and all that it opens. */
export default function Learn({code}:{code:string}){
 const {boot,can,go}=useSession(),menu=useMenu(),[still,setStill]=useStill(),role=boot.user!.role,admin=role===ADMIN,[kept,setKept]=useState<Kept>(boot.prefs?.learn||{}),[open,setOpen]=useState(false),[of,setOf]=useState(role),[ended,setEnded]=useState<Lesson|null>(null),[offer,setOffer]=useState(false),tour=useRef<Driver|null>(null),panel=useRef<HTMLDivElement>(null),turn=useRef(0);
 const may=(needs?:string)=>!needs||needs.split('|').some(one=>one==='owner'?boot.owner===true:one==='admin'?admin:one==='branches'?!admin&&boot.sites!.length>1:can(one)),mine=LESSONS.filter(one=>may(one.needs)),done=kept.done||[],listed=(who:string)=>(ROLES[who]||['start']).flatMap(id=>mine.filter(one=>one.id===id)),list=listed(of),own=listed(role),more=mine.filter(one=>!list.includes(one)),next=own.find(one=>!done.includes(one.id)),count=list.filter(one=>done.includes(one.id)).length;
 const latest=useRef(kept);latest.current=kept;
 const keep=(change:Kept)=>{const value={...latest.current,...change};latest.current=value;setKept(value);if(boot.prefs)boot.prefs.learn=value;api('prefs.save',{key:'learn',value}).catch(()=>{})};
 useEffect(()=>{let later=false;try{later=!!sessionStorage.getItem(LATER)}catch{}if(!kept.quiet&&!later&&next&&!boot.looking){const timer=setTimeout(()=>setOffer(true),900);return()=>clearTimeout(timer)}},[]);
 useEffect(()=>()=>{turn.current++;tour.current?.destroy()},[]);
 useEffect(()=>{if(!open)return;const before=document.activeElement as HTMLElement|null,key=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};panel.current?.focus();document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);before?.focus?.()}},[open]);
 const hush=()=>{setOffer(false);try{sessionStorage.setItem(LATER,'1')}catch{}};

 /** Shows the steps one after another, each on its own screen. A step whose place is not there is told in the middle. */
 async function show(steps:(Step&{where:string})[],finish?:()=>void){
  const mark=++turn.current;tour.current?.destroy();hush();setOpen(false);setEnded(null);let busy=false,here=-1;
  const drive:DriveStep[]=steps.map(({title,text},index)=>({popover:{title,description:text,showButtons:index?['next','previous','close']:['next','close'],onNextClick:()=>to(index+1),onPrevClick:()=>to(index-1),onCloseClick:()=>end()}}));
  const guide=driver({steps:drive,animate:!still&&!matchMedia('(prefers-reduced-motion:reduce)').matches,duration:260,overlayColor:'#0b1a3a',overlayOpacity:.5,stagePadding:6,stageRadius:8,popoverOffset:12,overlayClickBehavior:'none',disableActiveInteraction:true,allowKeyboardControl:false,onElementMissing:'stay',showProgress:true,progressText:'{{current}} of {{total}}',nextBtnText:'Next',prevBtnText:'Back',doneBtnText:'Done',closeBtnLabel:'End the lesson',popoverClass:'ln-step',smoothScroll:false});tour.current=guide;
  const end=()=>{turn.current++;document.removeEventListener('keydown',key,true);guide.destroy();tour.current=null},key=(event:KeyboardEvent)=>{const does:Record<string,()=>void>={Escape:end,ArrowRight:()=>to(here+1),ArrowLeft:()=>to(here-1)};if(does[event.key]){event.preventDefault();event.stopPropagation();does[event.key]()}};document.addEventListener('keydown',key,true);
  async function to(index:number){
   if(busy||index<0)return;if(index>=steps.length){end();finish?.();return}busy=true;const {where,at,pick}=steps[index];
   if(where&&!same(where)){const [screen,rest]=where.split('?');go(screen,Object.fromEntries(new URLSearchParams(rest)));await pause(still?60:320)}
   if(pick&&!find(at)){const waiting=await settled('.sf-section select'),paper=waiting&&[...document.querySelectorAll<HTMLOptionElement>('.sf-section select option')].find(one=>/\d{8}$/.test(one.value));if(paper)go(where.split('?')[0],{new:'1',from:paper.value})}
   const found=await settled(at);busy=false;if(turn.current!==mark)return;
   drive[index].element=found;here=index;if(guide.isActive())guide.moveTo(index);else guide.drive(index);
  }
  await to(0);
 }
 function start(lesson:Lesson){let where='';show(lesson.steps.map(step=>({...step,where:where=step.go||where})).filter(step=>may(step.needs)),()=>{if(!latest.current.done?.includes(lesson.id))keep({done:[...(latest.current.done||[]),lesson.id]});setEnded(lesson);setOpen(true)})}

 // The screen that is open: its name, what may be done on it, and the lessons that pass by it
 const link=linksOf(menu).find(item=>item.code===code),name=code==='HOME'?'Home':code==='PROFILE'?'Your profile':link?.label||'This screen',keys=[...new Set((link?.needs||'').split('|').map(one=>one.split('.')[0]))],parts=access.functions.filter(one=>keys.includes(one.key)),single=parts.length===1&&link?.needs===parts[0].key+'.view'?parts[0]:null,able=single?.actions.filter(one=>can(`${single.key}.${one}`))||[],unable=single?.actions.filter(one=>!able.includes(one))||[],about=mine.filter(one=>one.steps.some(step=>step.go.split('?')[0]===code));
 const words=(some:string[])=>some.map(one=>DOES[one]||one).join(', ');
 const PLACES:[string,string,string][]=[['.sx-title',name,'The name of the screen. What you can do next with an open record shows as buttons on the right.'],['.tote-sidebar','The records','Press one to open it. The arrows beside the title go to the one before or after.'],['.sx-tabs','The parts of the page','Press a name to go straight to that part.'],['.hm-list','The home pages','Manager is the everyday work, Today the figures of the day. Under them is what waits.'],['.ho-tiles','The figures','Press one to open the list behind it.'],['.sx-main','The page itself','A field with a red mark has to be filled in.'],['.sx-rail','The actions','Create, save, delete, print and more. What is grey cannot be used at this moment.']];
 const tellScreen=()=>show(PLACES.filter(([at])=>find(at)).map(([at,title,text])=>({go:'',where:'',at,title,text})));
 const row=(lesson:Lesson,at?:number)=>{const over=done.includes(lesson.id);return <li key={lesson.id} className={'ln-lesson'+(over?' ln-over':'')}><i aria-hidden="true">{over?<m.span key="done" initial={ended===lesson?{scale:0}:false} animate={{scale:1}} transition={{type:'spring',stiffness:420,damping:18,delay:.15}}><Check size={14}/></m.span>:at===undefined?'':at+1}</i><div><b>{lesson.title}</b><span>{lesson.text}</span></div><button type="button" className="sx-pill" aria-label={`${over?'Repeat':'Start'}: ${lesson.title}`} onClick={()=>start(lesson)}>{over?'Repeat':'Start'}</button></li>};
 return <div className="ln-at"><button type="button" className="tote-profile-icon" aria-label="Help and training" title="Help and training" aria-expanded={open} onClick={()=>{hush();setEnded(null);setOpen(!open)}}><HelpCircle size={20}/></button>
  {createPortal(<><AnimatePresence>{offer&&!open&&next&&<m.section key="offer" className="ln-offer" aria-label="Training" initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} exit={{opacity:0,y:24}}>
    <b>{done.length?'Carry on with your training':`Welcome, ${boot.user!.name}`}</b><p>{done.length?`Your next lesson is: ${next.title}.`:`Tote has short lessons for your work as ${role}. They show you the real screens, step by step.`}</p><div><button type="button" className="sx-pill cw-main" onClick={()=>start(next)}>{done.length?'Next lesson':'Start training'}</button><button type="button" className="sx-pill" onClick={hush}>Later</button><button type="button" className="ln-word" onClick={()=>{hush();keep({quiet:true})}}>Do not offer again</button></div></m.section>}</AnimatePresence>
   <AnimatePresence>{open&&<m.div key="shade" className="ln-shade" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setOpen(false)}/>}{open&&<m.div key="panel" ref={panel} tabIndex={-1} className="ln" role="dialog" aria-label="Help and training" initial={{x:'100%'}} animate={{x:0}} exit={{x:'100%'}}>
    <header><h2>Help and training</h2><button type="button" className="ln-shut" aria-label="Close help" title="Close" onClick={()=>setOpen(false)}><X size={18}/></button></header>
    {ended&&<m.div className="ln-ended" role="status" {...rise}><b>{`Done: ${ended.title}`}</b>{next?<><span>{`Next: ${next.title}`}</span><button type="button" className="sx-pill cw-main" onClick={()=>start(next)}>Next lesson</button></>:<span>You have finished every lesson for your work.</span>}</m.div>}
    <section><h3>{`On this screen: ${name}`}</h3>{able.length>0&&<p><b>You may</b> {words(able)}.</p>}{unable.length>0&&<p><b>You may not</b> {words(unable)}. Ask an administrator if you need it.</p>}
     <div className="ln-row"><button type="button" className="sx-pill" onClick={tellScreen}>Show me this screen</button>{about.slice(0,3).map(lesson=><button type="button" className="sx-pill" key={lesson.id} onClick={()=>start(lesson)}>{lesson.title}</button>)}</div></section>
    <section><h3>{of===role?'Your lessons':`Lessons for ${of}`}</h3>{admin&&<label className="ln-of"><span>Lessons for the role</span><select aria-label="Lessons for the role" value={of} onChange={event=>setOf(event.target.value)}>{Object.keys(ROLES).map(one=><option key={one}>{one}</option>)}</select></label>}
     <div className="ln-bar" role="progressbar" aria-label="Lessons done" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={count}><m.i initial={false} animate={{width:`${list.length?count/list.length*100:0}%`}} transition={{duration:.5}}/></div><p>{`${count} of ${list.length} done. A lesson opens other screens, so save your work first. It never saves or changes anything itself.`}</p>
     <ol>{list.map((lesson,at)=>row(lesson,at))}</ol></section>
    {more.length>0&&<details><summary>{`Other lessons you can follow (${more.length})`}</summary><ol>{more.map(lesson=>row(lesson))}</ol></details>}
    <section><h3>Options</h3><label className="ln-tick"><input type="checkbox" checked={!kept.quiet} onChange={event=>keep({quiet:!event.target.checked})}/><span>Offer my next lesson when I sign in</span></label><label className="ln-tick"><input type="checkbox" checked={!still} onChange={event=>{setStill(!event.target.checked);keep({still:!event.target.checked})}}/><span>Movement on the screens</span></label>
     <div className="ln-row"><button type="button" className="sx-pill" onClick={()=>{setOpen(false);go('PROFILE')}}>My profile and password</button>{done.length>0&&<button type="button" className="sx-pill" onClick={()=>{setEnded(null);keep({done:[]})}}>Start the training over</button>}</div></section></m.div>}</AnimatePresence></>,document.body)}</div>
}
