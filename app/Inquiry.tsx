// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {api,useSave,useSession,type Boot} from './api';
import {Choice,Group,None,Table,Text,useHover} from './parts';
import {ArrowDown,ArrowDownToLine,ArrowUp,ArrowUpToLine,Maximize,Menu,X} from './ToteIcons';
import './balance.css';

/** The same day 12 months ago, or the last of that month: where the inquiries start. */
export const yearAgo=()=>{const now=new Date(),then=new Date(now.getFullYear()-1,now.getMonth(),Math.min(now.getDate(),new Date(now.getFullYear()-1,now.getMonth()+1,0).getDate()),12);return then.toLocaleDateString('sv-SE')};
/** The first day of the fiscal year we are in: where the income statement starts. */
export const yearStart=(boot:Boot)=>{const [date,month]=String(boot.company!.fiscalYearStart).split('/'),now=new Date().toLocaleDateString('sv-SE'),year=Number(now.slice(0,4)),start=`${year}-${month}-${date}`;return start<=now?start:`${year-1}-${month}-${date}`};
/** A date, a branch or a ledger that is changed is searched for by itself, once the date is whole and nothing else is loading. */
export function useChosen(chosen:Record<string,string>,shown:Record<string,string>|undefined,busy:boolean,search:()=>void){
 const key=JSON.stringify(chosen),held=shown&&JSON.stringify(Object.fromEntries(Object.keys(chosen).map(one=>[one,shown[one]]))),tried=useRef(key),run=useRef(search);run.current=search;
 useEffect(()=>{
  const {from='',to=''}=chosen;if(busy||key===held||key===tried.current||[from,to].some(date=>date&&!/^(19|2\d)/.test(date))||from&&to&&from>to)return;
  const timer=setTimeout(()=>{tried.current=key;run.current()},500);return()=>clearTimeout(timer);
 },[key,held,busy]);
}
/** What was chosen on a page on accounts and goes along to the next one: also what was changed there without a new search. */
const ALONG=['site','ledgerType','local','currency','from','to'] as const;
export const along=(chosen:{get:(key:string)=>string|null|undefined})=>Object.fromEntries(ALONG.map(key=>[key,chosen.get(key)||'']).filter(one=>one[1])) as Record<string,string>;
/** The ledgers: Legal is in US dollars, Analytical in the currency that is chosen. Each entry is shown at the rate of its own date. */
export const LEDGERS:[string,string][]=[['Legal','Legal'],['Analytical','Analytical']];const DOLLAR='USD';
/** The currencies to choose from, the company's own first. */
const currencies=(boot:Boot)=>[...new Set([boot.company!.currency,...(boot.rates||[]).map(one=>one.code)])];
/** The currency someone last chose for Analytical: it is where every page starts for that person, also after signing in again. */
const kept=(boot:Boot)=>{const code=(boot.prefs?.ledgers as {analytical?:string}|undefined)?.analytical||'';return currencies(boot).includes(code)?code:''},keep=(boot:Boot,code:string)=>{const value={analytical:code};boot.prefs={...boot.prefs,ledgers:value};if(!boot.looking)api('prefs.save',{key:'ledgers',value}).catch(()=>{})};
/** The currency a ledger is shown in: the one on the page, the one last chosen, and before that the company's own or, where that is the dollar, the first other one. */
export const ledgerIn=(boot:Boot,type:string,local:string)=>type!=='Analytical'?DOLLAR:currencies(boot).includes(local)?local:kept(boot)||currencies(boot).find(code=>code!==DOLLAR)||'';
/** The ledger of a page from the menu: Legal, unless there are no dollars to show. */
export const ledgerFirst=(boot:Boot)=>boot.company!.currency===DOLLAR||boot.rates?.some(one=>one.code===DOLLAR&&one.rate)?'Legal':'Analytical';
/** The ledger in the company's own currency, for a page opened from a figure in it. */
export const ledgerOwn=(boot:Boot)=>boot.company!.currency===DOLLAR?{ledgerType:'Legal',local:ledgerIn(boot,'Analytical','')}:{ledgerType:'Analytical',local:boot.company!.currency};
export const NO_LOCAL='No local currency is set up. Add one under Conversion rates, or choose Legal.';
/** The type of the ledger and the currency it is in, which is chosen only for the local one. */
export const ledgerFields=(boot:Boot,type:string,local:string,change:(more:{type?:string;local?:string})=>void)=>({type:<Choice label="Ledger type" required must width={150} options={LEDGERS} value={type} onChange={type=>change({type})}/>,
 currency:type==='Analytical'&&currencies(boot).length>1?<Choice label="Ledger currency" must width={150} options={currencies(boot).map(code=>[code,code])} value={ledgerIn(boot,type,local)} onChange={local=>{keep(boot,local);change({local})}}/>:<Text label="Ledger currency" width={135} value={ledgerIn(boot,type,local)}/>});
/** What the wide inquiries share: a window, the menu of a line, and criteria kept under a code. */
type At<T>={line:T;top:number;left:number;/** The top and the right of the button that opened it. */over:number;beside:number};
/** A window above the page, closed with Escape, the cross or a press beside it. */
export function Window({title,buttons,wide,over,onClose,children}:{title:string;buttons?:ReactNode;/** Over the whole screen. */wide?:boolean;/** What opens above it, such as the menu of a line. */over?:ReactNode;onClose:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{const before=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>before?.focus()},[]);
 return <dialog ref={dialog} className={'bb-window'+(wide?' bb-wide':'')} aria-label={title} onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}><div><header><h2>{title}</h2><span>{buttons}<button type="button" className="sx-icon" aria-label="Close" onClick={onClose}><X size={16}/></button></span></header>{children}</div>{over}</dialog>
}
/** The open menu of a line, and the button that opens it. */
export function useLineMenu<T>(){
 const [menu,setMenu]=useState<At<T>|null>(null);
 useEffect(()=>{if(!menu)return;const shut=()=>setMenu(null),key=(event:KeyboardEvent)=>{if(event.key==='Escape')shut()};addEventListener('pointerdown',shut);addEventListener('scroll',shut,true);addEventListener('keydown',key);return()=>{removeEventListener('pointerdown',shut);removeEventListener('scroll',shut,true);removeEventListener('keydown',key)}},[menu]);
 const act=(line:T,name:string)=><button type="button" aria-label={`Actions for ${name}`} aria-haspopup="menu" onPointerDown={event=>event.stopPropagation()} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setMenu(menu?.line===line?null:{line,top:box.bottom+2,left:Math.min(box.left,innerWidth-190),over:box.top-2,beside:box.right+4})}}><Menu size={14}/></button>;
 return {menu,setMenu,act};
}
/** However many functions it has, all of them show, and never over the button that opened it: under it, else above it, else beside it. */
export function LineMenu<T>({menu,items,close}:{menu:At<T>;items:[string,()=>void][];close:()=>void}){
 const box=useRef<HTMLDivElement>(null),[place,setPlace]=useState<CSSProperties>({top:menu.top,left:menu.left});useLayoutEffect(()=>{const now=box.current!;const high=now.offsetHeight;setPlace(menu.top+high<=innerHeight-8?{top:menu.top,left:menu.left}:menu.over-high>=8?{top:menu.over-high,left:menu.left}:{top:Math.max(8,innerHeight-high-8),left:Math.min(menu.beside,innerWidth-now.offsetWidth-8)});now.querySelector('button')?.focus({preventScroll:true})},[menu,items.length]); // A page that scrolls closes the menu
 return <div ref={box} className="bb-menu" role="menu" style={place} onPointerDown={event=>event.stopPropagation()}>{items.map(([label,run])=><button type="button" role="menuitem" key={label} onClick={()=>{close();run()}}>{label}</button>)}</div>
}
/** The criteria in a window. Memo keeps them under a code, for this person only, and Recall brings them back. */
export function CriteriaWindow<C extends {[K in keyof C]:string}>({title,kept,of='',first,draft,onDraft,error,more,onOk,onClose,children}:{title:string;/** Other buttons, after OK. */more?:[string,()=>void][];/** Where the codes are kept. */kept:'memos'|'ledger'|'lists';/** Whose codes they are, where several inquiries share a place. */of?:string;first:C;draft:C;onDraft:(next:C)=>void;error:string;onOk:()=>void;onClose:()=>void;children:ReactNode}){
 const {boot}=useSession(),{error:failed,save}=useSave(),[memo,setMemo]=useState<'save'|'recall'|null>(null),[name,setName]=useState(''),[memos,setMemos]=useState<Record<string,C>>(()=>boot.prefs?.[kept]||{}),code=of+name.trim().toUpperCase(),mine=Object.keys(memos).filter(one=>one.startsWith(of)).sort(),bad=error||failed;
 const keep=(next:Record<string,C>)=>{setMemos(next);if(boot.prefs)boot.prefs[kept]=next;save(async()=>{await api('prefs.save',{key:kept,value:next})})};
 return <Window title={title} onClose={onClose} buttons={<><button type="button" className="sx-pill cw-main" onClick={onOk}>OK</button>{more?.map(([label,run])=><button type="button" className="sx-pill" key={label} onClick={run}>{label}</button>)}<button type="button" className="sx-pill" aria-pressed={memo==='save'} onClick={()=>setMemo(memo==='save'?null:'save')}>Memo</button><button type="button" className="sx-pill" aria-pressed={memo==='recall'} onClick={()=>setMemo(memo==='recall'?null:'recall')}>Recall</button></>}>
  {bad&&<p className="bb-error" role="alert">{bad}</p>}
  {memo==='save'&&<form className="bb-memo" onSubmit={event=>{event.preventDefault();if(!name.trim())return;keep({...memos,[code]:draft});setName('');setMemo(null)}}><Text label="Memo code" required width={180} limit={20} value={name} onChange={setName}/><button className="sx-pill" disabled={!name.trim()||!memos[code]&&Object.keys(memos).length>=30}>Keep these criteria</button></form>}
  {memo==='recall'&&<div className="bb-memo">{mine.length?<ul>{mine.map(code=><li key={code}><button type="button" onClick={()=>{onDraft({...first,...memos[code]});setMemo(null)}}>{code.slice(of.length)}</button><button type="button" className="sx-icon" aria-label={`Forget ${code.slice(of.length)}`} title={`Forget ${code.slice(of.length)}`} onClick={()=>{const {[code]:_,...rest}=memos;keep(rest)}}><X size={12}/></button></li>)}</ul>:<p className="cw-note">No records selected. Memo keeps the criteria under a code of your own.</p>}</div>}
  {children}</Window>
}

/** To the first, previous, next and last of something. */
export const Arrows=({of,runs}:{of:string;runs:((()=>void)|undefined)[]})=><span className="bb-arrows" role="group" aria-label={of}>{[ArrowUpToLine,ArrowUp,ArrowDown,ArrowDownToLine].map((Icon,at)=>{const label=`${['First','Previous','Next','Last'][at]} ${of}`;return <button type="button" className="sx-icon" key={at} aria-label={label} title={label} disabled={!runs[at]} onClick={runs[at]}><Icon size={16}/></button>})}</span>;
export type GridColumn<T>=[label:string,show:(row:T)=>string,right?:boolean];
const SIZES=[5,10,15,20,25,50,75,100,150,200,500,1000],asDate=(text:string)=>text.split('/').reverse().join('-');
/** The lines of an inquiry: searched, put in order by a column, so many at a time, or over the whole screen. What is not here yet is asked for when it is needed. */
export function Grid<T>({label,kind,columns,rows,total,start,onRest,items,cell,empty='Nothing was found.'}:{/** What it says without lines. */empty?:string;label:string;kind:string;columns:GridColumn<T>[];rows:T[];/** With those that are not here yet. */total:number;/** Lines at a time. */start:number;onRest?:()=>void;items:(row:T)=>[string,()=>void][];cell:(column:GridColumn<T>,row:T)=>ReactNode}){
 const hover=useHover(),[find,setFind]=useState(''),[order,setOrder]=useState<{at:number;down:boolean}|null>(null),[size,setSize]=useState(start),[page,setPage]=useState(0),[full,setFull]=useState(false),{menu,setMenu,act}=useLineMenu<T>(),sought=find.trim().toLowerCase(),sorted=order&&columns[order.at];
 let found=sought?rows.filter(row=>columns.some(column=>column[1](row).toLowerCase().includes(sought))):rows;
 if(sorted){const [name,show,right]=sorted,key=(row:T)=>/date/i.test(name)?asDate(show(row)):show(row),number=(text:string)=>text?Number(text.replaceAll(',','')):-Infinity;found=found.map((row,at)=>({row,at,key:key(row)})).sort((a,b)=>{const way=right?number(a.key)-number(b.key)||0:a.key.localeCompare(b.key,undefined,{numeric:true});return (order.down?-way:way)||a.at-b.at}).map(one=>one.row)}
 const narrowed=!!sought||!!order,count=sought?found.length:Math.max(total,found.length),pages=Math.max(1,Math.ceil(count/size)),now=Math.min(page,pages-1),shown=found.slice(now*size,(now+1)*size),short=rows.length<total&&(narrowed||(now+1)*size>rows.length);
 useEffect(()=>{if(short)onRest?.()},[short]);const to=(next:number)=>next>=0&&next<pages&&next!==now?()=>setPage(next):undefined;
 const body=<><div className="sx-tools cw-count bb-tools"><input type="search" aria-label={`Search in ${label}`} placeholder="Search" value={find} onChange={event=>{setFind(event.target.value);setPage(0)}}/><span className="bb-size"><Choice bare must label={`Lines to show in ${label}`} options={SIZES.map(one=>[String(one),`${one} lines`])} value={String(size)} onChange={value=>{setSize(Number(value));setPage(0)}}/></span><span className="sx-results" role="status">{short?'Loading…':count>shown.length&&shown.length?`${now*size+1} to ${now*size+shown.length} of ${count} Results`:`${count} ${count===1?'Result':'Results'}`}</span>{pages>1&&<Arrows of="page" runs={[to(0),to(now-1),to(now+1),to(pages-1)]}/>}{!full&&<button type="button" className="sx-icon" aria-label={`Full screen: ${label}`} title="Full screen" onClick={()=>setFull(true)}><Maximize size={16}/></button>}</div>
  <div className={`sx-grid bb-grid bb-${kind}`} tabIndex={0} role="region" aria-label={label}><table><thead><tr><th className="cw-index" aria-label="Line"/><th className="bb-act" aria-label="Actions"/>{columns.map(([name,,right],at)=><th key={at} className={right?'sx-number':undefined} aria-sort={order?.at===at?order.down?'descending':'ascending':undefined}><button type="button" className="bb-sort" title={`Put in order by ${name}`} onClick={()=>{setOrder(order?.at!==at?{at,down:false}:order.down?null:{at,down:true});setPage(0)}}>{name}{order?.at===at&&(order.down?<ArrowDown size={12}/>:<ArrowUp size={12}/>)}</button></th>)}</tr></thead>
   <tbody>{!shown.length&&<None span={columns.length+2} text={short?'Loading…':sought?'Nothing was found.':empty}/>}{shown.map((row,at)=><tr key={now*size+at}><td className="cw-index">{now*size+at+1}</td><td className="bb-act">{act(row,`line ${now*size+at+1}`)}</td>{columns.map((one,at)=><td key={at} className={one[2]?'sx-number':undefined} title={hover(one[0],one[1](row))}>{cell(one,row)}</td>)}</tr>)}</tbody></table></div></>,over=menu&&<LineMenu menu={menu} close={()=>setMenu(null)} items={items(menu.line)}/>;
 return full?<Window title={label} wide over={over} onClose={()=>setFull(false)}>{body}</Window>:<>{body}{over}</>
}
export type Rule={field:string;operator:string;value:string};
/** A field to compare: its name, and how its value is given. */
export type RuleField={id:string;label:string;date?:boolean;number?:boolean;options?:[string,string][]};
const OPERATORS:[string,string][]=['Equal','Greater than','Less than','Different'].map(one=>[one,one]),BLANK:Rule={field:'',operator:'',value:''};
/** Conditions that must all hold. Choosing a field begins with Equal, and another field empties the value. */
export function RuleWindow({fields,rules,onOk,onClose}:{fields:RuleField[];rules:Rule[];onOk:(rules:Rule[])=>void;onClose:()=>void}){
 const [draft,setDraft]=useState<Rule[]>([...rules,BLANK]),[error,setError]=useState(''),put=(at:number,more:Partial<Rule>)=>{setError('');setDraft(draft.map((one,i)=>i===at?{...one,...more}:one))},of=(rule:Rule)=>fields.find(one=>one.id===rule.field);
 const send=()=>{const held=draft.filter(one=>one.field||one.value.trim());if(held.some(one=>!one.field))return setError('Mandatory field.');const bad=held.find(one=>of(one)!.date&&!one.value||of(one)!.number&&!/^-?\d+(\.\d+)?$/.test(one.value.replaceAll(',','').trim()));if(bad)return setError(`Enter a value for ${of(bad)!.label}.`);onOk(held.map(one=>({...one,value:of(one)!.number?one.value.replaceAll(',','').trim():one.value.trim()})))};
 return <Window title="Search criteria" onClose={onClose} buttons={<button type="button" className="sx-pill cw-main" onClick={send}>OK</button>}>{error&&<p className="bb-error" role="alert">{error}</p>}<Group title="Criteria"><Table label="Criteria" rows={draft} empty="" onRemove={at=>setDraft(draft.filter((_,i)=>i!==at))} columns={[
  {label:'Field',show:(rule,at)=><span className="bb-pick"><Choice bare label={`Field ${at+1}`} options={fields.map(one=>[one.id,one.label])} value={rule.field} onChange={field=>put(at,{field,operator:field?'Equal':'',value:''})}/></span>},
  {label:'Operator',show:(rule,at)=><span className="bb-pick"><Choice bare must={!!rule.field} label={`Operator ${at+1}`} options={rule.field?OPERATORS:[]} value={rule.operator} onChange={operator=>put(at,{operator})}/></span>},
  {label:'Value',show:(rule,at)=>{const field=of(rule);return <span className="bb-pick">{field?.options?<Choice bare label={`Value ${at+1}`} options={field.options} value={rule.value} onChange={value=>put(at,{value})}/>:<input className="cw-cell" type={field?.date?'date':'text'} inputMode={field?.number?'decimal':undefined} maxLength={60} aria-label={`Value ${at+1}`} value={rule.value} onChange={event=>put(at,{value:event.target.value})}/>}</span>}}]}/>
  <button type="button" className="sx-pill cw-suggest" disabled={draft.length>=10} onClick={()=>setDraft([...draft,BLANK])}>Add line</button></Group></Window>
}
