// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {api,ApiError,day,saveCsv,useLoad,useSession} from './api';
import {Axis,cap,change,COLORS,full,GREY,nice,percent,press,said,short,type Tell,useWidth,wide} from './charts';
import {Mark,OWN,useColours} from './colours';
import {inMoney,useMoney} from './Money';
import {ArrowDown,ArrowUp,ChevronLeft,X} from './ToteIcons';
import './ceo.css';
import './home.css';
import './sales.css';
import {None} from './parts';

// What the home page, the board, the overview, the weekly brief and the map share: asking for figures, dates, and how they are drawn
export type Sum={net:string;quantity:string;invoices:number;customers:number};
export type Line={key:string;name:string;now:Sum;then:Sum;course?:Sum[];past?:Sum[]};
export type Answer={total:Line;count:number;rows:Line[]};
export type Dim='region'|'site'|'category'|'brand'|'subBrand'|'item'|'customer'|'area'|'rep';
export type Filters=Partial<Record<Dim,string[]>>;
export type Span={from:string;to:string};
export type Ask=Span&{cfrom?:string;cto?:string;by?:Dim;filters?:Filters;course?:Span[];past?:Span[];top?:number};
export const DIMS:[Dim,string,string][]=[['region','Region','regions'],['site','Branch','branches'],['category','Category','categories'],['brand','Brand','brands'],['item','Product','products'],['customer','Customer','customers'],['area','Area','areas'],['rep','Sales rep','sales reps']];
export const dimName=(dim:string)=>DIMS.find(one=>one[0]===dim)?.[1]||'Sub brand';
export const NONE:Record<string,string>={area:'No area',rep:'Not assigned',brand:'No brand',region:'No region'},nameOf=(dim:string,line:{key:string;name:string})=>line.name||NONE[dim]||'None';
/** Its name, after its colour if it has one of its own. */
export const Named=({dim,line}:{dim:string;line:{key:string;name:string}})=><span className="sa-name" title={nameOf(dim,line)}><Mark dim={dim} id={line.key}/>{nameOf(dim,line)}</span>;
export const num=(value:unknown)=>Number(value||0),net=(sum:Sum)=>num(sum.net);
export const plural=(count:number,one:string,many:string)=>`${count.toLocaleString('en-GB')} ${count===1?one:many}`;

/** Figures, a hundred questions or fewer; those on the screen stay until the new ones come. */
export function useFigures(asks:Ask[]|null){
 const {picked,refresh}=useSession(),{rate}=useMoney(),[got,setGot]=useState<{results:Answer[];today:string;key:string}|null>(null),[error,setError]=useState(''),[again,setAgain]=useState(0),key=asks?JSON.stringify(asks)+picked.join():'';
 useEffect(()=>{if(!asks?.length)return;let live=true;api('figures',{queries:asks}).then(data=>{if(live){setGot({...data,key});setError('')}},problem=>{if(!live)return;if((problem as ApiError).status===401)refresh();setError((problem as Error).message)});return()=>{live=false}},[key,again]);
 const results=useMemo(()=>got&&asks&&got.results.length===asks.length?inMoney(got.results,rate):null,[got,rate,asks?.length]);
 return {results,busy:!!key&&got?.key!==key&&!error,error,load:()=>setAgain(n=>n+1)};
}

// Dates, as 2026-12-31
const iso=(at:number)=>new Date(at).toISOString().slice(0,10);
export const now=()=>new Date().toLocaleDateString('sv-SE');
export const addDays=(date:string,by:number)=>iso(Date.parse(date)+by*864e5),daysIn=(from:string,to:string)=>Math.round((Date.parse(to)-Date.parse(from))/864e5)+1;
export function addMonths(date:string,by:number){const [y,m,d]=date.split('-').map(Number),last=new Date(Date.UTC(y,m+by,0)).getUTCDate();return iso(Date.UTC(y,m-1+by,Math.min(d,last)))}
export const monthStart=(date:string)=>date.slice(0,8)+'01',yearStart=(date:string)=>date.slice(0,4)+'-01-01',weekStart=(date:string)=>addDays(date,-((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));
export const quarterStart=(date:string)=>`${date.slice(0,5)}${String(Math.floor((+date.slice(5,7)-1)/3)*3+1).padStart(2,'0')}-01`;
/** The dry season starts in November, the rainy one in April. */
export const seasonStart=(date:string)=>{const y=+date.slice(0,4),m=+date.slice(5,7);return m>=11?`${y}-11-01`:m>=4?`${y}-04-01`:`${y-1}-11-01`};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export const monthWord=(month:number)=>MONTHS[month],dayText=(date:string,year=true)=>`${+date.slice(8)} ${MONTHS[+date.slice(5,7)-1]}${year?' '+date.slice(0,4):''}`;
export const spanText=(from:string,to:string)=>from===to?dayText(from):`${dayText(from,from.slice(0,4)!==to.slice(0,4))} to ${dayText(to)}`;
export type Step='day'|'week'|'month'|'quarter';
/** A period cut in days, weeks, months or quarters: what fits it, unless one is asked for. */
export function stretches(from:string,to:string,wanted:Step|'auto'='auto'):{step:Step;list:Span[]}{
 const days=daysIn(from,to),size={day:1,week:7,month:30,quarter:90},order:Step[]=['day','week','month','quarter'];let step:Step=wanted==='auto'?days<=16?'day':days<=100?'week':days<=940?'month':'quarter':wanted;
 while(step!=='quarter'&&days/size[step]>58)step=order[order.indexOf(step)+1];
 const first={day:(d:string)=>d,week:weekStart,month:monthStart,quarter:quarterStart}[step],next={day:(d:string)=>addDays(d,1),week:(d:string)=>addDays(d,7),month:(d:string)=>addMonths(d,1),quarter:(d:string)=>addMonths(d,3)}[step],list:Span[]=[];
 for(let at=first(from);at<=to&&list.length<62;at=next(at)){const end=addDays(next(at),-1);list.push({from:at<from?from:at,to:end>to?to:end})}return {step,list};
}
export const stretchText=(one:Span,step:Step,long=false)=>step==='quarter'?`Q${Math.floor((+one.from.slice(5,7)-1)/3)+1} ${long?one.from.slice(0,4):`'${one.from.slice(2,4)}`}`:step==='month'?`${MONTHS[+one.from.slice(5,7)-1]} ${long?one.from.slice(0,4):`'${one.from.slice(2,4)}`}`:long?spanText(one.from,one.to):dayText(one.from,false);

/** Every value there is to pick for these, over all sales, with its colour. A colour belongs to the thing, not to its place in a list. */
export function useThings(dims:Dim[]){
 const own=useColours(),{results}=useFigures(useMemo(()=>dims.map(by=>({from:'2000-01-01',to:now(),by})),[dims.join()])),found=useMemo(()=>new Map(dims.map((dim,at)=>[dim,(results?.[at].rows||[]).map(row=>({key:row.key,name:nameOf(dim,row)}))])),[results]);
 return {list:(dim:Dim)=>found.get(dim)||[],color:(dim:Dim,key:string)=>{if(OWN.includes(dim))return own(dim,key);const at=(found.get(dim)||[]).map(one=>one.key).sort().indexOf(key);return at<0||at>=COLORS.length?GREY:COLORS[at]},name:(dim:Dim,key:string)=>found.get(dim)?.find(one=>one.key===key)?.name||key||NONE[dim]||'None'};
}
/** Up or down, with an arrow and in words for who cannot see the colour. */
export function Delta({value,points}:{value:number|null;/** Points of share instead of percent. */points?:boolean}){
 if(value===null)return <span className="sa-delta">new</span>;const flat=Math.abs(value)<.05,words=points?`${value>0?'+':value<0?'−':''}${Math.abs(value).toFixed(1)} pts`:`${value>0?'+':value<0?'−':''}${percent(Math.abs(value))}`;
 return <span className={'sa-delta'+(flat?'':value>0?' sa-up':' sa-down')}>{!flat&&(value>0?<ArrowUp size={11}/>:<ArrowDown size={11}/>)}{flat?'level':words}</span>
}
export const moved=(sum:Line)=>change(net(sum.now),net(sum.then));
export const Card=({title,note,wide,tools,children,className=''}:{title:ReactNode;note?:ReactNode;wide?:boolean;tools?:ReactNode;children:ReactNode;className?:string})=><section className={`ho-card${wide?' ho-wide':''} ${className}`}><header><div className="sa-head"><h2>{title}</h2>{note&&<small>{note}</small>}</div>{tools}</header>{children}</section>;
export const Tile=({label,value,title,note,main,run}:{label:string;value:ReactNode;title?:string;note?:ReactNode;main?:boolean;run?:()=>void})=>{const inside=<><span>{label}</span><b title={title}>{value}</b><small>{note}</small></>,name='ho-tile'+(main?' sa-main':'');return run?<button type="button" className={name} onClick={run}>{inside}</button>:<div className={name}>{inside}</div>};

export type Series={key:string;name:string;color:string;values:(number|null)[];/** The time before: paler. */was?:boolean;/** Where it stood before, as a level mark. */marks?:(number|null)[]};
type Plot={names:string[];longs?:string[];series:Series[];tell:Tell;say?:(value:number)=>string;height?:number;what?:string;onOpen?:(at:number,key:string)=>void;picked?:number;onPick?:(at:number)=>void};
const most=(series:Series[])=>Math.max(0,...series.flatMap(one=>[...one.values,...(one.marks||[])]).map(value=>value||0));
const told=(series:Series[],at:number,say:(value:number)=>string):[string,string,string?][]=>series.filter(one=>one.values[at]!==null).map(one=>[one.name+(one.marks?.[at]?` (${say(one.marks[at]!)} before)`:''),say(one.values[at]!),one.color]);
/** Columns side by side for each stretch of time. */
export function Bunches({names,longs=names,series,tell,say=full,height=250,what='Sales',onOpen,picked,onPick}:Plot){
 const [ref,width]=useWidth(),ticks=nice(most(series)),left=Math.max(...ticks.map(tick=>wide(short(tick))))+10,slot=(width-left)/Math.max(1,names.length),gap=Math.max(2,Math.min(14,slot*.18)),bar=Math.max(1.5,Math.min(34,(slot-gap)/Math.max(1,series.length)-1.5)),y=(value:number)=>height-24-(height-40)*Math.max(0,value)/ticks.at(-1)!,step=Math.ceil((Math.max(...names.map(name=>wide(name)),0)*1.5+8)/Math.max(slot,1));
 return <div ref={ref} className="ct">{width>0&&<svg width={width} height={height} role="group" aria-label={what}><Axis ticks={ticks} y={y} left={left} right={width} say={short}/>{names.map((name,at)=>{const start=left+slot*at+(slot-(bar+1.5)*series.length)/2,show=(event:React.SyntheticEvent)=>{tell(event,longs[at],told(series,at,say));onPick?.(at)};
  return <g key={at} className="ct-mark" tabIndex={0} role={onOpen?'button':'img'} aria-label={`${longs[at]}: ${told(series,at,say).map(line=>`${line[0]} ${line[1]}`).join(', ')||'nothing yet'}`} onPointerMove={show} onFocus={show} onPointerLeave={()=>tell(null)} onBlur={()=>tell(null)} onClick={()=>onOpen?.(at,'')} onKeyDown={event=>{if(onOpen&&event.key==='Enter')onOpen(at,'')}}>
   <rect x={left+slot*at} y={0} width={slot} height={height-20} fill={picked===at?'#e6e9fd':'transparent'} opacity={.7}/>{series.map((one,n)=>{const value=one.values[at]||0,tall=y(0)-y(value),x=start+n*(bar+1.5),mark=one.marks?.[at];return <g key={one.key+n} onClick={onOpen&&one.key?event=>{event.stopPropagation();onOpen(at,one.key)}:undefined}>{tall>0&&<path d={cap(x,y(0)-tall,bar,tall)} fill={one.color} opacity={one.was?.35:1}/>}{!!mark&&mark>0&&<rect x={x-1} y={y(mark)-1} width={bar+2} height={2} fill="#191919"/>}</g>})}
   {(names.length-1-at)%step===0&&<text x={Math.max(left+wide(name)/2,Math.min(width-wide(name)/2,left+slot*(at+.5)))} y={height-6} textAnchor="middle" fill="#595959">{name}</text>}</g>})}</svg>}</div>
}
/** A line for each thing; the time before is thinner and paler. */
export function Curves({names,longs=names,series,tell,say=full,height=220,what='Sales',onOpen}:Plot&{axis?:(value:number)=>string}){
 const [ref,width]=useWidth(),[at,setAt]=useState(-1),ticks=nice(most(series)),left=Math.max(...ticks.map(tick=>wide(say===full?short(tick):say(tick))))+10,gap=names.length>1?(width-left-10)/(names.length-1):0,x=(n:number)=>names.length>1?left+gap*n:(left+width)/2,y=(value:number)=>height-24-(height-40)*Math.max(0,value)/ticks.at(-1)!,step=Math.ceil((Math.max(...names.map(name=>wide(name)),0)*1.5+8)/Math.max(gap,1));
 const show=(event:React.SyntheticEvent,n:number)=>{setAt(n);tell(event,longs[n],told(series,n,say))},away=()=>{setAt(-1);tell(null)},parts=(one:Series)=>{const all:string[][]=[[]];one.values.forEach((value,n)=>{if(value===null){if(all.at(-1)!.length)all.push([])}else all.at(-1)!.push(`${x(n)},${y(value)}`)});return all.filter(part=>part.length)};
 return <div ref={ref} className="ct">{width>0&&<svg width={width} height={height} tabIndex={0} role="group" aria-label={`${what}. Use the arrow keys to read each stretch.`} className={onOpen?'ct-press':undefined} onPointerMove={event=>show(event,Math.max(0,Math.min(names.length-1,Math.round((event.clientX-event.currentTarget.getBoundingClientRect().left-left)/(gap||1)))))} onPointerLeave={away} onBlur={away} onClick={()=>at>=0&&onOpen?.(at,'')} onKeyDown={event=>{const by={ArrowLeft:-1,ArrowRight:1}[event.key];if(by){event.preventDefault();show(event,Math.max(0,Math.min(names.length-1,(at<0?names.length-1:at)+by)))}else if(event.key==='Enter'&&at>=0)onOpen?.(at,'')}}><Axis ticks={ticks} y={y} left={left} right={width} say={say===full?short:say}/>
  {names.map((name,n)=>(names.length-1-n)%step===0&&<text key={n} x={Math.max(left+wide(name)/2,Math.min(width-wide(name)/2,x(n)))} y={height-6} textAnchor="middle" fill="#595959">{name}</text>)}{at>=0&&<line x1={x(at)} x2={x(at)} y1={8} y2={y(0)} stroke="#595959"/>}
  {series.map((one,n)=><g key={one.key+n}>{parts(one).map((part,i)=>part.length>1?<polyline key={i} points={part.join(' ')} fill="none" stroke={one.color} strokeWidth={one.was?1.5:2.5} opacity={one.was?.45:1} strokeLinejoin="round"/>:<circle key={i} cx={part[0].split(',')[0]} cy={part[0].split(',')[1]} r={one.was?2.5:4} opacity={one.was?.45:1} fill={one.color}/>)}{at>=0&&!one.was&&one.values[at]!==null&&<circle cx={x(at)} cy={y(one.values[at]!)} r={4} fill={one.color} stroke="#fff" strokeWidth={2}/>}</g>)}</svg>}</div>
}
export const Legend=({items}:{items:[string,string,boolean?][]})=><div className="ct-legend">{items.map(([name,color,was])=><span key={name}><i className="ct-box" style={{background:color,opacity:was?.35:1}}/><span className="sa-name">{name}</span></span>)}</div>;
/** Who makes up the whole. */
export function Ring({parts,middle,tell,onOpen}:{parts:{key:string;name:string;color:string;value:number}[];middle:string;tell:Tell;onOpen?:(key:string)=>void}){
 const all=parts.filter(one=>one.value>0),sum=all.reduce((n,one)=>n+one.value,0),round=2*Math.PI*62;let at=0;if(!sum)return <p className="cw-note">Nothing was sold here.</p>;
 return <div className="sa-ring"><svg viewBox="0 0 160 160" role="group" aria-label="Shares">{all.map(one=>{const size=one.value/sum*round,from=at;at+=size;return <circle key={one.key} className="ct-mark" cx={80} cy={80} r={62} fill="none" stroke={one.color} strokeWidth={26} strokeDasharray={`${Math.max(.5,size-2)} ${round}`} strokeDashoffset={-from} transform="rotate(-90 80 80)" {...press(onOpen&&(()=>onOpen(one.key)))} aria-label={`${one.name}: ${percent(one.value/sum*100)}`} onPointerMove={event=>tell(event,one.name,[['sales',full(one.value),one.color],['share',percent(one.value/sum*100)]])} onPointerLeave={()=>tell(null)}/>})}<text x={80} y={86} textAnchor="middle" fontWeight={700} fontSize={18} fill="#191919">{middle}</text></svg>
  <ul>{all.map(one=><li key={one.key}><i style={{background:one.color}}/><span title={one.name}>{one.name}</span><b>{percent(one.value/sum*100)}</b></li>)}</ul></div>
}
/** A bar next to where it stood before. */
export const Meter=({part,was,color=COLORS[0]}:{part:number;was?:number;color?:string})=><u className="sa-meter"><s style={{width:`${Math.max(part>0?1:0,Math.min(1,part)*100)}%`,background:color}}/>{was!==undefined&&was>0&&<i style={{left:`${Math.min(100,was*100)}%`}}/>}</u>;
export type Col={label:string;right?:boolean;/** Left out first where there is little room. */spare?:boolean;show:(row:Line,at:number)=>ReactNode;value?:(row:Line)=>number|string};
/** Rows in order of sales; each opens what is behind it, and each heading sorts. */
export function League({rows,of,cols,onOpen,few=8,name,none='Nothing was sold here.'}:{rows:Line[];of:string;cols:Col[];onOpen?:(row:Line)=>void;few?:number;name:(row:Line,at:number)=>ReactNode;none?:string}){
 const [all,setAll]=useState(false),[sort,setSort]=useState<[string,number]|null>(null),by=sort&&cols.find(col=>col.label===sort[0]),sorted=by?.value?[...rows].sort((a,b)=>{const [x,y]=[by.value!(a),by.value!(b)];return (x<y?-1:x>y?1:0)*sort![1]}):rows,shown=all?sorted:sorted.slice(0,few);
 return <><div className="sa-table"><table><thead><tr><th className="sa-rank">#</th><th>{of}</th>{cols.map(col=><th key={col.label} className={[col.right&&'sa-n',col.spare&&'sa-spare'].filter(Boolean).join(' ')||undefined} aria-sort={sort?.[0]===col.label?sort[1]>0?'ascending':'descending':undefined}>{col.value?<button type="button" onClick={()=>setSort(sort?.[0]===col.label?[col.label,-sort[1]]:[col.label,-1])}>{col.label}</button>:col.label}</th>)}</tr></thead>
  <tbody>{!rows.length&&<None span={cols.length+2} text={none}/>}{shown.map((row,at)=><tr key={row.key} className={onOpen?'sa-open':undefined} onClick={onOpen&&(()=>onOpen(row))}><td className="sa-rank">{at+1}</td><th scope="row">{onOpen?<button type="button" onClick={event=>{event.stopPropagation();onOpen(row)}}>{name(row,at)}</button>:name(row,at)}</th>{cols.map(col=><td key={col.label} className={[col.right&&'sa-n',col.spare&&'sa-spare'].filter(Boolean).join(' ')||undefined}>{col.show(row,at)}</td>)}</tr>)}</tbody></table></div>
  {rows.length>few&&<button type="button" className="ct-more" onClick={()=>setAll(!all)}>{all?'Show fewer':`Show all ${rows.length}`}</button>}</>
}

export type Look={title:string;from:string;to:string;cfrom?:string;cto?:string;filters:Filters;/** What each picked value is called. */names?:Record<string,string>;tab?:Dim|'lines'|'time'};
const TABS:[Dim|'lines'|'time',string][]=[['time','Over time'],['region','Regions'],['site','Branches'],['brand','Brands'],['category','Categories'],['item','Products'],['customer','Customers'],['rep','Sales reps'],['lines','Invoices']];
/** What is behind a figure: over time, by anything, and the lines themselves. Pressing a row goes one deeper. */
export function Drill({look,tell,onClose}:{look:Look;tell:Tell;onClose:()=>void}){
 const {can,go}=useSession(),color=useColours(),money=useMoney(),[path,setPath]=useState<{dim:Dim;key:string;name:string}[]>([]),[tab,setTab]=useState<Dim|'lines'|'time'>(look.tab||'time'),box=useRef<HTMLElement>(null),shut=useRef(onClose);shut.current=onClose;
 useEffect(()=>{const was=document.activeElement as HTMLElement|null;box.current?.focus();const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();shut.current()}};document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('keydown',key,true);was?.focus?.()}},[]);
 const filters=useMemo(()=>({...look.filters,...Object.fromEntries(path.map(one=>[one.dim,[one.key]]))}) as Filters,[path,look]),{from,to,cfrom,cto}=look,base={from,to,...(cfrom?{cfrom,cto}:{}),filters},cut=useMemo(()=>stretches(from,to),[from,to]),before=useMemo(()=>cfrom?stretches(cfrom,cto!,cut.step).list.slice(0,cut.list.length):undefined,[cfrom,cto,cut]);
 const {results,busy,error}=useFigures([{...base,course:cut.list,...(before?{past:before}:{})},...(tab==='lines'||tab==='time'?[]:[{...base,by:tab}])]),lines=useLoad<{lines:Record<string,any>[];count:number}>(tab==='lines'&&(can('ceo.view')||can('margins.view'))?'sales.detail':null,{by:'lines',from,to,filters}).data;
 const total=results?.[0].total,rows=results?.[1]?.rows||[],top=Math.max(1,...rows.map(row=>net(row.now))),whole=total?net(total.now):0,tabs=TABS.filter(([id])=>(id!=='lines'||can('ceo.view')||can('margins.view'))&&!path.some(one=>one.dim===id)&&(id==='time'||id==='lines'||(look.filters[id]?.length??2)>1));
 const deeper=(row:Line)=>{const dim=tab as Dim,next=[...path,{dim,key:row.key,name:nameOf(dim,row)}];setPath(next);setTab(TABS.find(([id])=>id!=='time'&&id!=='lines'&&!next.some(one=>one.dim===id)&&id!=='site'&&id!=='rep')?.[0]||'time')},title=[look.title,...path.map(one=>one.name)].join(', ');
 const save=()=>tab==='lines'?saveCsv(title,[['Date','Invoice','Customer','Product','Quantity','Sales'],...(lines?.lines||[]).map(row=>[day(row.date),row.number,row.customerName||row.customer,row.name||row.product,row.quantity,row.net])]):tab==='time'?saveCsv(title,[['Period','Sales','Before','Invoices'],...cut.list.map((one,at)=>[stretchText(one,cut.step,true),total!.course![at].net,total!.past?.[at]?.net||'',String(total!.course![at].invoices)])]):saveCsv(title,[[dimName(tab),'Sales','Before','Quantity','Invoices','Customers'],...rows.map(row=>[nameOf(tab,row),row.now.net,row.then.net,row.now.quantity,String(row.now.invoices),String(row.now.customers)])]);
 return <div className="sa-back" onPointerDown={event=>{if(event.target===event.currentTarget)onClose()}}><section ref={box} tabIndex={-1} className="sa-sheet" role="dialog" aria-modal="true" aria-label={title}>
  <header><div className="sa-head"><h2>{look.title}</h2><small>{spanText(from,to)}{cfrom?`, against ${spanText(cfrom,cto!)}`:''}</small></div><button type="button" className="sx-pill" disabled={!total} onClick={save}>Download</button><button type="button" className="sa-x" aria-label="Close" onClick={onClose}><X size={18}/></button></header>
  <div className="sa-body ho">{path.length>0&&<nav className="sa-path" aria-label="Picked"><button type="button" className="sx-pill" onClick={()=>{setTab(path.at(-1)!.dim);setPath(path.slice(0,-1))}}><ChevronLeft size={12}/>Back</button>{path.map(one=><span key={one.dim}><small>{dimName(one.dim)}</small> <Mark dim={one.dim} id={one.key}/>{one.dim==='customer'&&can('customers.view')?<button type="button" onClick={()=>go('CUSTOMER_HUB',{number:one.key})}>{one.name}</button>:one.name}</span>)}</nav>}
   {error&&<p className="cw-note" role="alert">{error}</p>}{total&&<div className="ho-tiles" aria-busy={busy}><Tile main label={`Sales, ${money.code}`} value={short(whole)} title={full(whole)} note={cfrom&&<><Delta value={moved(total)}/> from {short(net(total.then))}</>}/><Tile label="Invoices" value={total.now.invoices.toLocaleString('en-GB')} note={cfrom&&`${total.then.invoices} before`}/><Tile label="Customers buying" value={total.now.customers} note={cfrom&&`${total.then.customers} before`}/><Tile label="Units" value={short(num(total.now.quantity))} note={num(total.now.quantity)>0&&`${full(Math.round(whole/num(total.now.quantity)*100)/100)} each`}/></div>}
   <div className="ho-tabs" role="group" aria-label="Look at it by">{tabs.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</div>
   {!total?!error&&<p className="cw-note">Loading…</p>:tab==='time'?<><Bunches names={cut.list.map(one=>stretchText(one,cut.step))} longs={cut.list.map(one=>stretchText(one,cut.step,true))} series={[...(before?[{key:'',name:'Before',color:COLORS[0],was:true,values:cut.list.map((_,at)=>total.past?.[at]?net(total.past[at]):null)}]:[]),{key:'',name:'Sales',color:COLORS[0],values:total.course!.map(net)}]} tell={tell}/>{before&&<Legend items={[['Now',COLORS[0]],['Before',COLORS[0],true]]}/>}</>
    :tab==='lines'?!lines?<p className="cw-note">Loading…</p>:<div className="sa-table"><table><thead><tr><th>Date</th><th>Invoice</th><th className="sa-spare">Customer</th><th>Product</th><th className="sa-n sa-spare">Quantity</th><th className="sa-n">Sales</th></tr></thead><tbody>{lines.lines.map((row,at)=><tr key={at}><td>{day(row.date)}</td><td>{can(row.kind==='credit'?'credits.view':'invoices.view')?<button type="button" className="sa-link" onClick={()=>go(row.kind==='credit'?'CREDITS':'INVOICES',{number:row.number})}>{row.number}</button>:row.number}</td><td className="sa-spare sa-long" title={row.customerName||row.customer}>{row.customerName||row.customer}</td><td className="sa-long" title={row.name||row.product}>{row.name||row.product}</td><td className="sa-n sa-spare">{full(num(row.quantity))}</td><td className="sa-n">{money.show(row.net)}</td></tr>)}</tbody></table>{!lines.lines.length&&<p className="cw-note">Nothing was sold here.</p>}{lines.count>lines.lines.length&&<p className="cw-note">{`The newest ${lines.lines.length} of ${lines.count} lines. Narrow it to see the others.`}</p>}</div>
    :<League key={tab} rows={rows} of={dimName(tab)} few={20} onOpen={path.length<5?deeper:undefined} name={row=><><Named dim={tab} line={row}/><Meter part={net(row.now)/top} was={cfrom?net(row.then)/top:undefined} color={OWN.includes(tab)?color(tab,row.key):undefined}/></>} cols={[{label:'Sales',right:true,value:row=>net(row.now),show:row=><span title={money.show(row.now.net)}>{short(net(row.now))}</span>},...(cfrom?[{label:'Change',right:true,value:(row:Line)=>moved(row)??1e9,show:(row:Line)=><Delta value={moved(row)}/>}]:[]),{label:'Share',right:true,spare:true,value:row=>net(row.now),show:row=>whole>0?percent(net(row.now)/whole*100):'-'},{label:'Invoices',right:true,spare:true,value:row=>row.now.invoices,show:row=>row.now.invoices}]}/>}
  </div></section></div>
}
