// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useSession} from './api';
import {createContext,useContext,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import ToteCrumbs from './ToteCrumbs';
import {goes,LineMenu,useLineMenu,useLines,Window,type Item} from './lines';
import {FEW,textOf,useTools} from './tools';
import {ArrowDown,ArrowDownToLine,ArrowUp,ArrowUpToLine,Check,ChevronDown,ChevronsDownUp,ChevronsUpDown,ChevronUp,Home,LogOut,Plus,Printer,RefreshCw,Save,Trash2,Triangle,Upload,X,ListPlus} from './ToteIcons';
import ToteInformationMessage from './ToteInformationMessage';

export type Button={label:string;run:()=>void;off?:boolean;main?:boolean;/** Asked before it is done, for what cannot be undone. */ask?:string};
type Run=(()=>void)|false|undefined;
export type Rail=Partial<Record<'New'|'Save'|'Create'|'Delete'|'Cancel'|'Refresh'|'Print'|'Export',Run>>;
const ICONS={New:Plus,Save,Create:Check,Delete:Trash2,Cancel:X,Refresh:RefreshCw,Print:Printer,Export:Upload},TILES=['New','Save','Create','Delete','Cancel'];
type Closed={closed:string[];toggle:(title:string)=>void};
const Sections=createContext<Closed>({closed:[],toggle:()=>{}});
const place=(title:string)=>'section-'+title.replace(/\W+/g,'-');
/** The frame of a screen as in Tote: path, record arrows, title, buttons, tabs, sections, the actions on the right and the records on the left. */
export function Page({crumbs,title,buttons=[],arrows,tabs,views,rail,sidebar,error,notice,closes,actions,children}:{/** What the Actions button at the right opens. */actions?:Item[];crumbs?:string[];title:string;buttons?:Button[];/** To the first, previous, next and last record. */arrows?:Run[];/** The titles of the sections. */tabs?:string[];/** Pages that belong together: a tab for each. */views?:[label:string,here:boolean,run:()=>void][];rail?:Rail;sidebar?:ReactNode;error?:string;notice?:string;/** It can be closed: back to the page it was opened from, or home. */closes?:boolean;children:ReactNode}){const close=useSession()?.close,{menu,setMenu,act}=useLineMenu<string>();
 const [closed,setClosed]=useState<string[]>([]),[tab,setTab]=useState(0),[asked,setAsked]=useState<Button|null>(null),main=useRef<HTMLElement>(null);
 useEffect(()=>{if(error)main.current?.scrollTo({top:0})},[error]);
 const toggle=(name:string)=>setClosed(all=>all.includes(name)?all.filter(other=>other!==name):[...all,name]),show=(at:number)=>{setTab(at);if(!at){main.current?.scrollTo({top:0});return}const name=tabs![at-1];setClosed(all=>all.filter(other=>other!==name));document.getElementById(place(name))?.scrollIntoView({block:'start'})};
 const entries=Object.entries(rail||{}) as [keyof typeof ICONS,Run][],press=(button:Button)=>button.ask?setAsked(button):button.run();
 const draw=([name,run]:[keyof typeof ICONS,Run])=>{const Icon=ICONS[name];return <button type="button" key={name} className={'sx-icon'+(TILES.includes(name)?' sx-tile':'')} aria-label={name} title={name} disabled={!run} onClick={run?()=>press({label:name,run,ask:name==='Delete'?'This cannot be undone. Delete it?':undefined}):undefined}><Icon size={16}/></button>};
 const tools=entries.filter(([name])=>!TILES.includes(name));
 return <Sections.Provider value={{closed,toggle}}><div className="sf cw">{sidebar}<div className="sx-page">{crumbs&&<ToteCrumbs crumbs={crumbs}/>}
  <div className="sx-title">{arrows&&<div className="sx-arrows">{[ArrowUpToLine,ArrowUp,ArrowDown,ArrowDownToLine].map((Icon,at)=><button type="button" key={at} aria-label={['First record','Previous record','Next record','Last record'][at]} disabled={!arrows[at]} onClick={arrows[at]||undefined}><Icon size={16}/></button>)}</div>}<h1 title={title}>{title}</h1><div className="sx-actions">{buttons.map(button=><button type="button" key={button.label} className={'sx-pill'+(button.main?' cw-main':'')} disabled={button.off} onClick={()=>press(button)}>{button.label}</button>)}{closes&&<button type="button" className="sx-close" aria-label="Close page" onClick={close}><LogOut size={20}/></button>}</div></div>
  {views&&<nav className="sx-tabs" aria-label={title}>{views.map(([label,here,run])=><button type="button" key={label} aria-current={here?'page':undefined} onClick={here?undefined:run}>{label}</button>)}</nav>}
  {tabs&&<div className="sx-tabs"><button type="button" className="sx-home" aria-label="All sections" aria-current={tab===0||undefined} onClick={()=>show(0)}><Home/></button>{tabs.map((name,at)=><button type="button" key={name} aria-current={tab===at+1||undefined} onClick={()=>show(at+1)}>{name}</button>)}<span className="sx-tab-tools"><button type="button" className="sx-icon" aria-label="Expand all" title="Expand all" onClick={()=>setClosed([])}><ChevronsUpDown/></button><button type="button" className="sx-icon" aria-label="Collapse all sections" title="Collapse all sections" onClick={()=>setClosed(tabs)}><ChevronsDownUp/></button></span></div>}
  <div className="sx-body"><main ref={main} className="sx-main">{error&&<Message bad>{error}</Message>}{notice&&<Message>{notice}</Message>}{children}</main>
   {(entries.length>0||!!actions?.length)&&<aside className="sx-rail" aria-label="Actions">{entries.filter(([name])=>TILES.includes(name)).map(draw)}{tools.length>0&&tools.length<entries.length&&<hr/>}{tools.map(draw)}{!!actions?.length&&<span className="cw-acts" title="Actions">{act('page',title)}</span>}</aside>}</div></div>{menu&&actions&&<LineMenu menu={menu} items={actions} close={()=>setMenu(null)}/>}
  {asked&&<ToteInformationMessage title={asked.label} message={asked.ask!} ask={asked.label} onClose={reason=>{setAsked(null);if(reason==='ok')asked.run()}}/>}</div></Sections.Provider>
}
export const Message=({bad,children}:{bad?:boolean;children:ReactNode})=><p className={'sf-message'+(bad?' cw-bad':'')} role={bad?'alert':'status'}><span>{children}</span></p>;
export function Section({title,home,note,brief,children}:{title:string;/** What it says while it is folded. */brief?:string;/** The first part of a record, with the house. */home?:boolean;note?:string;children:ReactNode}){
 const {closed,toggle}=useContext(Sections),shut=closed.includes(title);
 return <section className="sf-section" id={place(title)}><header className="sf-head">{home&&<Home/>}<h2 title={title}>{title}</h2><span className="sf-head-tools"><button type="button" className="sx-icon" aria-label={(shut?'Expand ':'Collapse ')+title} aria-expanded={!shut} onClick={()=>toggle(title)}>{shut?<ChevronDown/>:<ChevronUp/>}</button></span></header>{shut?brief&&<p className="cw-note">{brief}</p>:<>{note&&<p className="cw-note">{note}</p>}{children}</>}</section>
}
export const Group=({title,children}:{title:string;children:ReactNode})=><div className="sf-group" role="group" aria-label={title}><h3 title={title}>{title}</h3>{children}</div>;
/** Another record, to open with a click. */
export const Jump=({label,value,run,width=240}:{label:string;value:string;run?:()=>void;width?:number})=>value?<div className="sf-field sf-readonly" style={size(width)}><Head label={label}/><span className="sf-box cw-jump">{run?<button type="button" title={value} onClick={run}>{value}</button>:<span title={value}>{value}</span>}</span></div>:null;
export const Fields=({children}:{children:ReactNode})=><div className="sf-fields">{children}</div>;
type Common={label:string;width?:number;required?:boolean;help?:string};
const Head=({label,required}:Common)=><span className="sf-label"><span title={label}>{label}</span>{required&&<b aria-hidden="true">*</b>}</span>;
const Help=({help}:{help?:string})=>help?<small className="cw-help">{help}</small>:null;
const size=(width=240)=>({'--w':width+'px'} as React.CSSProperties);
export function Text({value,onChange,type='text',placeholder,number,complete='off',limit,after,...rest}:Common&{/** A button at the end of the field. */after?:ReactNode;value:string;onChange?:(value:string)=>void;type?:string;placeholder?:string;number?:boolean;complete?:string;limit?:number}){
 if(type==='tel'&&onChange){const put=onChange,digits=value.length;onChange=text=>put(text.replace(/\D/g,'').replace(/^0+/,''));rest.help=digits&&digits!==10?`${digits} ${digits===1?'digit':'digits'}. It must be 10.`:rest.help||'10 digits, without the 0'}
 return <label className={'sf-field'+(number?' sf-number':'')+(onChange?'':' sf-readonly')} style={size(rest.width)}><Head {...rest}/><span className="sf-box"><input type={type==='date'&&!onChange?'text':type} value={type==='date'&&!onChange?value.split('-').reverse().join('/'):value} title={type==='password'?undefined:value||undefined} readOnly={!onChange} required={rest.required} maxLength={limit} placeholder={placeholder} autoComplete={complete} inputMode={number?'decimal':undefined} onChange={event=>onChange?.(event.target.value)}/>{after}</span><Help help={rest.help}/></label>
}
export function Memo({value,onChange,limit,...rest}:Common&{value:string;onChange:(value:string)=>void;limit?:number}){
 return <label className="sf-field sf-memo cw-memo" style={size(rest.width??504)}><Head {...rest}/><textarea value={value} maxLength={limit} onChange={event=>onChange(event.target.value)}/><Help help={rest.help}/></label>
}
/** Where money is received or paid from: the cash account, or the bank or POS machine, to choose when the company has several. */
export function BankField({method,company,banks,value,name,onChange}:{method:string;company:Record<string,any>;/** By the way of paying, for a new one. */banks?:Record<string,{code:string;name:string}[]>;value:string;name?:string;onChange?:(value:string)=>void}){
 if(method==='Cash')return <Text label="Cash" width={165} help="Cash account" value={company.cashAccount||''}/>;
 const from=banks?.[method]||[];if(onChange&&from.length>1)return <Choice label="Bank" required width={260} options={from.map(one=>[one.code,`${one.code} ${one.name}`])} value={value} onChange={onChange}/>;
 return <Text label="Bank" width={165} help={(onChange?from[0]?.name:name)||'Bank account'} value={(onChange?from[0]?.code:value)||company.bankAccount||''}/>;
}
/** The logo of Tote, in the colour the company chose. */
export const Logo=({className=''}:{className?:string})=><span className={'tl '+className} role="img" aria-label="Tote"/>;
export function Choice({value,onChange,options,empty='',bare,must,...rest}:Common&{value:string;onChange:(value:string)=>void;options:[string,string][];empty?:string;bare?:boolean;/** Without an empty choice. */must?:boolean}){
 const box=<span className="sf-box"><select aria-label={rest.label} value={value} title={options.find(option=>option[0]===value)?.[1]} required={rest.required} onChange={event=>onChange(event.target.value)}>{!must&&!(rest.required&&value&&options.some(option=>option[0]===value))&&<option value="">{empty}</option>}{options.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><i><Triangle style={{transform:'rotate(180deg)'}}/></i></span>;
 return bare?box:<label className="sf-field" style={size(rest.width)}><Head {...rest}/>{box}<Help help={rest.help}/></label>
}
export function Tick({label,checked,onChange,help,off}:{label:string;checked:boolean;off?:boolean;onChange:(value:boolean)=>void;help?:string}){
 const id=useId();return <div className="cw-tick"><input id={id} type="checkbox" checked={checked} disabled={off} onChange={event=>onChange(event.target.checked)}/><label htmlFor={id}>{label}{help&&<small>{help}</small>}</label></div>
}
/** The lines of a long list on one page, and the buttons that turn it. */
export const PAGE=100,turn=(page:number,count:number,go:(page:number)=>void):Button[]=>[{label:'Back',off:page<1,run:()=>go(page-1)},{label:'Next',off:(page+1)*PAGE>=count,run:()=>go(page+1)}];
export type Column<T>={label:string;right?:boolean;show:(row:T,at:number)=>ReactNode;/** Its text on hover, when it may be cut. */title?:(row:T)=>string;/** What is pressed in it is done there, such as Send again; what only opens something is in the menu of the line. */acts?:boolean};
/** The columns of every table that hold account numbers, one or several with a comma between them. */
const NUMBERED=['Account','General accounts','Control','Offset'];
/** What a cell says on hover: its own text, and with an account number the name of the account. */
export function useHover(){const names=useSession()?.boot.accounts;return (label:string,text:string|undefined)=>names&&text&&NUMBERED.includes(label)?text.split(', ').map(code=>Object.hasOwn(names,code)?`${code} ${names[code]}`:code).join('\n'):text||undefined}
/** A table that scrolls inside its own box, with numbered lines. */
/** What an empty table says, under its headings. */
export const None=({span,text}:{span:number;text:string})=><tr className="cw-none"><td colSpan={span}><span>{text||'No lines.'}</span></td></tr>;
export function Table<T>({label,columns,rows,empty,bare,still,fixed,page=0,size,onRemove,onInsert}:{/** Without the number of lines and the tools. */bare?:boolean;/** Without functions on its lines. */still?:boolean;/** Its order is its meaning, as in a statement: it is not sorted or filtered. */fixed?:boolean;/** The page shown, where so many lines are shown at a time. */page?:number;size?:number;label:string;columns:Column<T>[];rows:T[];empty:string;onRemove?:(at:number)=>void;/** A new line before this one. */onInsert?:(at:number)=>void}){
 type Line={row:T;at:number};const hover=useHover(),[full,setFull]=useState(false),all=rows.map((row,at):Line=>({row,at})),typed=!!(onRemove||onInsert);
 const tools=useTools<Line>({label,rows:all,still:bare||fixed||typed,onFull:full||bare?undefined:()=>setFull(true),heads:columns.map(one=>{const text=({row,at}:Line)=>textOf(one.show(row,at));return {label:one.label,right:one.right,text:!one.acts&&!bare&&all.some(line=>text(line))?text:undefined}})}),{found}=tools;
 // A page that is no longer there is the last one
 const from=size?Math.min(page,Math.max(0,Math.ceil(found.length/size)-1))*size:0,shown=size?found.slice(from,from+size):found;
 const {act,layer}=useLines<Line>({label,rows:shown,tools:bare?undefined:tools.items,cells:({row,at})=>columns.map(one=>[one.label,one.show(row,at),one.acts]),first:({at})=>[...(onInsert?[['Insert',()=>onInsert(at),<ListPlus key="i" size={16}/>] as Item]:[]),...(onRemove?[['Delete',rows.length>1?()=>onRemove(at):null,<Trash2 key="d" size={16}/>] as Item]:[])]});
 const body=<>{!bare&&<div className="sx-tools cw-count bb-tools">{tools.search(FEW)}<span className="sx-results" role="status">{shown.length<found.length?`${from+1} to ${from+shown.length} of ${found.length} Results`:tools.narrowed?`${found.length} of ${rows.length} Results`:`${rows.length} ${rows.length===1?'Result':'Results'}`}</span>{tools.buttons(FEW)}</div>}<div className="sx-grid" tabIndex={0} role="region" aria-label={label}><table><thead><tr><th className="cw-index" aria-label="Line"/>{!still&&<th className="bb-act" aria-label="Actions">{act(-1)}</th>}{columns.map((column,i)=><th key={i} hidden={tools.hides(i)} className={column.right?'sx-number':undefined} aria-sort={tools.sort(i)}>{tools.head(i)}</th>)}</tr></thead>
  <tbody>{!shown.length&&<None span={columns.length+(still?1:2)} text={rows.length?'Nothing was found.':empty}/>}{shown.map(({row,at},n)=><tr key={at}><td className="cw-index">{from+n+1}</td>{!still&&<td className="bb-act">{act(n)}</td>}{columns.map((column,i)=>{const cell=column.show(row,at);return <td key={i} hidden={tools.hides(i)} className={column.right?'sx-number':undefined} title={hover(column.label,column.title?.(row))}>{column.acts?cell:goes(cell).words}</td>})}</tr>)}</tbody></table></div>
  {layer}{tools.layer}</>;
 return full?<Window title={label} wide onClose={()=>setFull(false)}>{body}</Window>:body
}
