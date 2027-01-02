// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {Fragment,isValidElement,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactElement,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {saveCsv} from './api';
import {ArrowDown,ArrowDownToLine,ArrowUp,ArrowUpToLine,Menu,X} from './ToteIcons';
/** A function of a line: its name, what it does (nothing when it cannot be done now), and its picture. */
export type Item=[label:string,run:(()=>void)|null,icon?:ReactNode];
/** What a cell opens is in the menu of its line, and the cell itself only says it. Takes the buttons out of a cell: its words, and what they open. */
export function goes(node:ReactNode):{words:ReactNode;opens:[string,()=>void][]}{
 const opens:[string,()=>void][]=[],walk=(one:ReactNode,at=0):ReactNode=>{
  if(Array.isArray(one))return one.map((each,n)=><span key={n}>{n>0&&isValidElement(each)&&each.type==='button'?', ':''}{walk(each,n)}</span>);
  if(!isValidElement(one)||one.type!=='button')return one;const {onClick,children}=(one as ReactElement<{onClick:()=>void;children:ReactNode}>).props,text=[children].flat(9).map(each=>isValidElement(each)?(each as ReactElement<{children:ReactNode}>).props.children:each).flat(9).filter(each=>typeof each==='string'||typeof each==='number').join('');
  if(text)opens.push([text,()=>onClick()]);return <span key={at} data-goes="">{children}</span>};
 return {words:walk(node),opens};
}
/** The name of it in the menu: what the column is called, and its number. */
export const opening=(label:string,text:string,/** What kind of document the line is. */kind?:ReactNode)=>{const what=label.replace(/ ?no\.?$/i,'');return `${!what||/^(number|document|entry|function|name)$/i.test(what)?typeof kind==='string'&&kind||'Open':what} ${text}`};
const sign=(path:string)=><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>,VIEW=sign('M4 4h16v16H4zM4 9h16M9 13h7M9 16h5'),GO=sign('M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'),COPY=sign('M9 9h11v11H9zM5 15H4V4h11v1'),DOWN=sign('M12 4v11M7 11l5 5 5-5M4 20h16');
/** What a table shows, for a copy or a file: without its numbers and menus, and of a field what is in it. */
const said=(row:HTMLTableRowElement)=>[...row.cells].filter(cell=>!cell.hidden&&!cell.matches('.bb-act,.cw-index,.sa-rank')).map(cell=>{const fields=[...cell.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select')];return (fields.length?fields.map(one=>one instanceof HTMLSelectElement?one.selectedOptions[0]?.text||'':one.type==='checkbox'?one.checked?'Yes':'No':one.value).join(' '):cell.textContent||'').replace(/\s+/g,' ').trim()}),
 linesIn=(table:HTMLTableElement|null)=>[...table?.tBodies||[]].flatMap(body=>[...body.rows]).filter(row=>row.querySelector('.bb-act button')),sheet=(table:HTMLTableElement)=>[...[...table.tHead?.rows||[]].slice(-1),...linesIn(table)].map(said),copy=(rows:string[][])=>{void navigator.clipboard?.writeText(rows.map(row=>row.join('\t')).join('\n')).catch(()=>{})};
/** What the wide inquiries share: a window, the menu of a line, and criteria kept under a code. */
type At<T>={line:T;top:number;left:number;/** The top and the right of the button that opened it. */over:number;beside:number;button:Element;/** Where it is drawn: in the page, or in the window it was opened in. */host:Element};
/** A window above the page, closed with Escape, the cross or a press beside it. */
export function Window({title,buttons,wide,slim,over,onClose,children}:{title:string;buttons?:ReactNode;/** One line by itself. */slim?:boolean;/** Over the whole screen. */wide?:boolean;/** What opens above it, such as the menu of a line. */over?:ReactNode;onClose:()=>void;children:ReactNode}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{const before=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>before?.focus()},[]);
 return <dialog ref={dialog} className={'bb-window'+(wide?' bb-wide':'')+(slim?' bb-slim':'')} aria-label={title} onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}><div><header><h2>{title}</h2><span>{buttons}<button type="button" className="sx-icon" aria-label="Close" onClick={onClose}><X size={16}/></button></span></header>{children}</div>{over}</dialog>
}
/** The open menu of a line, and the button that opens it. */
export function useLineMenu<T>(){
 const [menu,setMenu]=useState<At<T>|null>(null);
 useEffect(()=>{if(!menu)return;const shut=()=>setMenu(null),/* Only a scroll that moves its line closes it, not the end of one from before */moved=()=>{const now=menu.button.getBoundingClientRect();if(Math.abs(now.top-2-menu.over)>1||Math.abs(now.right+4-menu.beside)>1)shut()},key=(event:KeyboardEvent)=>{if(event.key==='Escape')return shut();const all=[...document.querySelectorAll<HTMLButtonElement>('.bb-menu button:not(:disabled)')],now=all.indexOf(document.activeElement as HTMLButtonElement),to=({ArrowDown:now+1,ArrowUp:now-1,Home:0,End:all.length-1} as Record<string,number>)[event.key];if(to!==undefined&&all.length){event.preventDefault();all[(to+all.length)%all.length].focus()}};addEventListener('pointerdown',shut);addEventListener('scroll',moved,true);addEventListener('keydown',key);return()=>{removeEventListener('pointerdown',shut);removeEventListener('scroll',moved,true);removeEventListener('keydown',key)}},[menu]);
 const act=(line:T,name:string)=><button type="button" aria-label={`Actions for ${name}`} aria-haspopup="menu" onPointerDown={event=>event.stopPropagation()} onClick={event=>{const box=event.currentTarget.getBoundingClientRect();setMenu(menu?.line===line?null:{line,top:box.bottom+2,left:Math.min(box.left,innerWidth-198),over:box.top-2,beside:box.right+4,button:event.currentTarget,host:event.currentTarget.closest('dialog')||document.body})}}><Menu size={14}/></button>;
 return {menu,setMenu,act};
}
/** However many functions it has, all of them show, and never over the button that opened it: under it, else above it, else beside it. */
export function LineMenu<T>({menu,items,close}:{menu:At<T>;items:Item[];close:()=>void}){
 const box=useRef<HTMLDivElement>(null),[place,setPlace]=useState<CSSProperties>({top:menu.top,left:menu.left});useLayoutEffect(()=>{const now=box.current!;const high=now.offsetHeight,left=`max(8px,min(${menu.left}px,calc(100vw - ${now.offsetWidth+8}px)))`;setPlace(menu.top+high<=innerHeight-8?{top:menu.top,left}:menu.over-high>=8?{top:menu.over-high,left}:{top:Math.max(8,innerHeight-high-8),left:Math.min(menu.beside,innerWidth-now.offsetWidth-8)});now.querySelector('button')?.focus({preventScroll:true})},[menu,items.length]); // A page that scrolls closes the menu
 const row=menu.button.closest<HTMLTableRowElement>('td.bb-act')?.closest('tr'),inTable=!!menu.button.closest('.bb-act'),all:Item[]=row?[...items,['Copy the line',()=>copy([said(row)]),COPY]]:items,signs=inTable||items.some(one=>one[2]),/* A rule around Popup view and before the copies, as in every list */parts=(at:number)=>inTable&&at>0&&(all[at][0]==='Popup view'||all[at-1][0]==='Popup view'||all[at][0]==='Copy the line'||all[at-1][0]==='Copy the table');
 return createPortal(<div ref={box} className="bb-menu" role="menu" style={place} onPointerDown={event=>event.stopPropagation()}>{all.map(([label,run,icon],at)=><Fragment key={label+at}>{parts(at)&&<hr/>}<button type="button" role="menuitem" title={label} disabled={!run} onClick={()=>{close();run?.()}}>{signs&&<i>{icon||inTable&&(label==='Popup view'?VIEW:GO)}</i>}<span>{label}</span></button></Fragment>)}</div>,menu.host)
}
/** The menu over a table, in its headings: a line by itself, and all that it shows as a file or a copy. */
export function TableMenu({label,onView,tools}:{label:string;/** Opens the first line by itself. */onView?:()=>void;/** The tools of the table, for the button that was pressed. */tools?:(by:Element)=>Item[]}){
 const {menu,setMenu,act}=useLineMenu<string>(),table=menu?.button.closest('table')||null,count=linesIn(table).length;
 return <>{act(label,label)}{menu&&table&&<LineMenu menu={menu} close={()=>setMenu(null)} items={[['Popup view',count&&onView?onView:null],[`Excel export (CSV), ${count} ${count===1?'line':'lines'} shown`,count?()=>saveCsv(label,sheet(table)):null,DOWN],['Copy the table',count?()=>copy(sheet(table)):null,COPY],...(tools?.(menu.button)||[])]}/>}</>
}
/** To the first, previous, next and last of something. */
export const Arrows=({of,runs}:{of:string;runs:((()=>void)|undefined)[]})=><span className="bb-arrows" role="group" aria-label={of}>{[ArrowUpToLine,ArrowUp,ArrowDown,ArrowDownToLine].map((Icon,at)=>{const label=`${['First','Previous','Next','Last'][at]} ${of}`;return <button type="button" className="sx-icon" key={at} aria-label={label} title={label} disabled={!runs[at]} onClick={runs[at]}><Icon size={16}/></button>})}</span>;

/** One line as a form, with the ones before and after it. */
export const LineView=({title,cells,right=[],runs,onClose}:{title:string;cells:[label:string,show:ReactNode,acts?:boolean][];/** The columns of figures. */right?:string[];runs:((()=>void)|undefined)[];onClose:()=>void})=><Window slim title={title} onClose={onClose} buttons={<Arrows of="line" runs={runs}/>}><dl className="bb-view">{cells.filter(one=>one[0]).map(([label,show,acts],at)=><div key={at}><dt>{label}</dt><dd className={right.includes(label)?'sx-number':undefined}>{acts?show:goes(show).words||'–'}</dd></div>)}</dl></Window>;
/** What every table shares: the menu at the start of a line, and its Popup view, one line as a form with the ones before and after it. */
export function useLines<T>({label,rows,cells,first,more,tools}:{/** More in the menu over the table. */tools?:(by:Element)=>Item[];label:string;rows:T[];/** Each column of a line: its heading, what it shows, and whether it is used there. */cells:(row:T,at:number)=>[label:string,show:ReactNode,acts?:boolean][];/** What comes before Popup view. */first?:(row:T,at:number)=>Item[];/** What comes after it. */more?:(row:T,at:number)=>Item[]}){
 const {menu,setMenu,act}=useLineMenu<number>(),[view,setView]=useState<number|null>(null),[right,setRight]=useState<string[]>([]),row=menu?rows[menu.line]:undefined,seen=view!==null?rows[view]:undefined,to=(at:number)=>at>=0&&at<rows.length&&at!==view?()=>setView(at):undefined;
 const items=(row:T,at:number):Item[]=>{const all=cells(row,at),kind=all.find(one=>one[0]==='Document')?.[1];return [...(first?.(row,at)||[]),['Popup view',()=>{setRight([...menu?.button.closest('table')?.querySelectorAll('thead :is(.sx-number,.sa-n)')||[]].map(one=>one.textContent||''));setView(at)}],...(more?.(row,at)||[]),...all.flatMap(([label,show,acts])=>acts?[]:goes(show).opens.map(([text,run]):Item=>[opening(label,text,label==='Document'?undefined:kind),run]))]};
 return {/** The button of a line, or of the headings with -1. */act:(at:number)=>at<0?<TableMenu label={label} tools={tools} onView={()=>setView(0)}/>:act(at,`line ${at+1}`),layer:<>{menu&&row!==undefined&&<LineMenu menu={menu} close={()=>setMenu(null)} items={items(row,menu.line)}/>}
  {seen!==undefined&&<LineView title={`${label}: line ${view!+1} of ${rows.length}`} right={right} cells={cells(seen,view!)} onClose={()=>setView(null)} runs={[to(0),to(view!-1),to(view!+1),to(rows.length-1)]}/>}</>};
}
/** The same, around a table that draws itself. */
export function Acts<T>({children,...of}:Parameters<typeof useLines<T>>[0]&{children:(act:(at:number)=>ReactNode)=>ReactNode}){const {act,layer}=useLines<T>(of);return <>{children(act)}{layer}</>}
