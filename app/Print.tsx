'use client';
import {type ReactNode} from 'react';
import {amount,day,quantity,useSession} from './api';
import './print.css';

type Row=Record<string,any>;
const long=()=>new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}),css=(value:string)=>JSON.stringify(value).replace(/</g,'\\3c ');
/** The paper, with the company and the page number at the foot of every page. */
export function Paper({wide,name}:{wide?:boolean;/** Said on every page, beside the company. */name?:string}){
 const {boot}=useSession();return <style dangerouslySetInnerHTML={{__html:`@page{size:A4 ${wide?'landscape':'portrait'};margin:10mm 10mm 15mm;@bottom-left{content:${css([boot.company!.name,name].filter(Boolean).join(' - '))};font:700 8pt Arial;width:70%}@bottom-right{content:"Page " counter(page) " / " counter(pages);font:8pt Arial}}`}}/>
}
/** The title over a page that is printed as it looks. */
export const PrintTop=({title,wide}:{title:string;wide?:boolean})=><><Paper wide={wide}/><div className="pr-top"><span>{long()}</span>{title}</div></>;

export type Cell=ReactNode;/** Text alone is the title of the lines under it. */export type Line=Cell[]|string;export type Head=[label:string,right?:boolean];
/** Numbers, dates and short codes stay on one line; anything longer may break. */
const whole=(cell:Cell,columns:number)=>typeof cell==='string'&&(/^[-\d.,/]+$/.test(cell)&&cell.length<=(columns>12?11:15)||/^[A-Z]{3,6}\d{8}$/.test(cell)||cell.length<=(columns>12?6:columns>7?8:12)&&!/\s/.test(cell));
const Lines=({heads,rows,total,sums,counted}:{heads:Head[];rows:Line[];/** The line under everything. */total?:Cell[];/** Which lines are totals themselves. */sums?:(at:number)=>boolean;/** The column to write in by hand. */counted?:number})=><><tbody>{rows.map((row,at)=>typeof row==='string'?<tr key={at} className="pr-break"><td colSpan={heads.length}>{row}</td></tr>:<tr key={at} className={sums?.(at)?'pr-sum':undefined}>{row.map((cell,i)=><td key={i} className={[heads[i][1]&&'pr-n',i===counted&&'pr-count',whole(cell,heads.length)&&'pr-keep'].filter(Boolean).join(' ')||undefined}>{cell}</td>)}</tr>)}</tbody>{total&&<tbody><tr className="pr-all">{total.map((cell,i)=><td key={i} className={heads[i][1]?'pr-n':undefined}>{cell}</td>)}</tr></tbody>}</>;
const Band=({heads}:{heads:Head[]})=><tr className="pr-band">{heads.map(([label,right])=><th key={label} className={right?'pr-n':undefined}>{label}</th>)}</tr>;
/** A list: its title and date and the names of the columns on every page, what was asked for, and the total at the end. */
export function Report({title,asked=[],heads,rows,total,sums}:{title:string;asked?:[string,string][];heads:Head[];rows:Line[];total?:Cell[];sums?:(at:number)=>boolean}){
 const {boot}=useSession(),now=new Date();return <div className={'pr'+(heads.length>12?' pr-many':'')}><Paper wide={heads.length>7}/>
  <div className="pr-cover"><img src={boot.company!.logo||'/assets/tote-logo.png'} alt=""/><div><h1>{title}</h1><p>{`${now.toLocaleDateString('en-GB')} ${now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}, printed by ${boot.user!.name}`}</p></div></div>
  {asked.length>0&&<table className="pr-asked"><thead><tr className="pr-band"><th colSpan={2}>Selection criteria</th></tr></thead><tbody>{asked.map(([label,value])=><tr key={label}><td>{label}</td><td>{value}</td></tr>)}</tbody></table>}
  <table className="pr-lines"><thead><tr className="pr-page"><th colSpan={heads.length}><span>{long()}</span>{title}</th></tr><tr className="pr-gap"><th colSpan={heads.length}/></tr><Band heads={heads}/></thead><Lines {...{heads,rows,total,sums}}/></table>{!rows.length&&<p>Nothing was found.</p>}</div>
}
/** A letter: the company, the address in the window of the envelope, the facts, the lines, and the totals at the foot. */
export function Letter({title,number,site,to,facts,heads,rows,total,taxes,totals,note,counted}:{title:string;number?:string;site?:string;to?:Row;facts:[string,string|undefined|false][];heads:Head[];rows:Cell[][];total?:Cell[];taxes?:Cell[][];totals?:[string,string][];note?:string;counted?:number}){
 const {boot}=useSession(),company=boot.company!,branch=boot.sites!.find(one=>one.code===site);
 return <div className="pr pr-letter"><Paper name={[title,number].filter(Boolean).join(' ')}/><div className="pr-head"><div className="pr-from"><img src={company.logo||'/assets/tote-logo.png'} alt=""/><div><b>{company.legalName}</b>{[branch&&`${branch.name} branch`,branch?.address||company.address,branch?.phone||company.phone,company.email,company.taxNumber&&`Tax number ${company.taxNumber}`].filter(Boolean).map(line=><span key={line}>{line}</span>)}</div></div><div className="pr-name"><h1>{title}</h1>{number&&<b>{number}</b>}</div></div>
  <div className="pr-who"><address>{to&&<><b>{to.name}</b>{[to.address,to.phone,to.email,to.taxNumber&&`Tax number ${to.taxNumber}`].filter(Boolean).map((line:string)=><span key={line}>{line}</span>)}</>}</address><dl className="pr-facts">{facts.filter(fact=>fact[1]).map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl></div>
  <table className="pr-lines"><thead><Band heads={heads}/></thead><Lines {...{heads,rows,total,counted}}/></table>
  <div className="pr-foot"><div>{!!taxes?.length&&<table><thead><Band heads={[['Tax'],['Rate %',true],['Excluding tax',true],['Tax amount',true]]}/></thead><Lines heads={[['Tax'],['Rate %',true],['Excluding tax',true],['Tax amount',true]]} rows={taxes}/></table>}{note&&<p>{note}</p>}</div>
   <div>{!!totals?.length&&<table className="pr-totals"><tbody>{totals.map(([label,value],at)=><tr key={label} className={at===totals.length-1?'pr-all':undefined}><td>{label}</td><td>{value}</td></tr>)}</tbody></table>}</div></div>
  <p className="pr-legal">{[company.legalName,company.registrationNumber&&`Registration number ${company.registrationNumber}`,company.taxNumber&&`Tax number ${company.taxNumber}`].filter(Boolean).join(' - ')}</p></div>
}

/** What each document is called on paper. */
const TITLES:Record<string,string>={quote:'Quote',order:'Order acknowledgment',delivery:'Delivery note',return:'Return note',invoice:'Invoice',credit:'Credit memo',payment:'Payment receipt',request:'Purchase request',porder:'Purchase order',receipt:'Receipt note',preturn:'Return note',pinvoice:'Invoice control note',pcredit:'Credit memo control note',ppayment:'Payment slip',stockin:'Miscellaneous receipt',stockout:'Miscellaneous issue',transfer:'Transfer note',count:'Stock count list',expense:'Payment slip'};
const NONE='0.0000',exact=(value:number)=>amount((Math.round(value*1e4)/1e4).toFixed(4)),unitOf=(line:Row)=>line.pack==='box'?`${line.unit} of ${line.size}`:line.unit;
const lots=(line:Row)=>(line.lots||[]).filter((lot:Row)=>lot.lot).map((lot:Row)=><small key={lot.lot}>{`Batch ${lot.lot}, expires ${day(lot.expiry)}: ${quantity(lot.quantity)}`}</small>);
/** Any document, on paper. What it holds follows the standard printed forms: prices on quotes, orders and invoices, none on what goes with the goods. */
export function PrintDocument({row,extra,numbers}:{row:Row;extra:Row;/** The name of its number and its party. */numbers:{number:string;party:string}}){
 const {boot}=useSession(),own=boot.company!.currency,branch=(code:string)=>{const name=boot.sites!.find(one=>one.code===code)?.name;return name?`${name} (${code})`:code},kind=row.kind as string,lines:Row[]=row.lines||[],same={title:TITLES[kind],number:row.number as string,site:row.site as string,to:extra.party as Row|undefined};
 const facts:[string,string|undefined|false][]=[['Date',day(row.date)],[numbers.party||'Site',row.party||branch(row.site)],['Reference',row.reference],['Valid until',row.valid&&day(row.valid)],['Order no.',kind==='quote'||kind==='request'?'':row.order],['Delivery no.',row.move],['Return no.',row.back],['Invoice no.',row.bill&&['credit','pcredit'].includes(kind)&&row.bill],['Payment term',extra.terms],['Due date',row.due&&day(row.due)],['Currency',row.currency]];
 if(kind==='payment'||kind==='ppayment')return <Letter {...same} facts={facts.slice(0,3).concat([['Paid by',row.method],['Currency',row.currency]])} heads={[['Order no.'],['Description'],['Amount',true]]} rows={[[row.order,row.refund?'Refund':kind==='payment'?'Payment received':'Payment made',amount(row.amount)]]} totals={[['Total '+(row.currency||own),amount(row.amount)]]}/>;
 if(kind==='expense')return <Letter {...same} facts={[['Date',day(row.date)],['Site',branch(row.site)],['Paid by',row.method],['Reference',row.reference],['Cash register',row.register],['Currency',row.currency]]} heads={[['Account'],['Description'],['Amount',true]]} rows={[[`${row.account} ${row.accountName}`,row.description,amount(row.amount)]]} totals={[['Total '+(row.currency||own),amount(row.amount)]]}/>;
 if(kind==='count'){
  const open=row.state==='Open',batches=lines.some(line=>line.lot);
  return <Letter {...same} facts={[['Date',day(row.date)],['Stock site',branch(row.site)],['Status',open?'Being counted':row.state],['Description',row.description]]} counted={open?batches?6:4:undefined} heads={[['Product'],['Description'],...(batches?[['Batch'],['Expiry date']] as Head[]:[]),['Unit'],['In stock',true],['Counted',true],['Difference',true]]} rows={lines.map(line=>[line.product,line.description,...(batches?[line.lot,line.expiry&&day(line.expiry)]:[]),line.unit,quantity(line.stock)||'0',line.counted?quantity(line.counted)||'0':'',line.variance?quantity(line.variance)||'0':''])}/>;
 }
 const priced=row.total!==undefined&&row.net!==undefined,less=priced&&lines.some(line=>line.discount!==NONE&&!line.sample),reasons=lines.some(line=>line.reason);
 const heads:Head[]=[['Product'],['Description'],['Quantity',true],['Unit'],...(less?[['Gross price',true],['Disc. %',true]] as Head[]:[]),...(priced?[['Net price',true],['Tax %',true],['Amount - tax',true]] as Head[]:[]),...(reasons?[['Reason']] as Head[]:[])];
 const rows=lines.map(line=>[line.product,<>{line.description}{line.sample&&<small>Free sample</small>}{lots(line)}</>,quantity(line.quantity),unitOf(line),...(less?[line.sample?'':amount(line.grossPrice),line.sample?'':quantity(line.discount)]:[]),...(priced?[line.sample?'Free':amount(line.netPrice),quantity(line.rate),amount(line.amount)]:[]),...(reasons?[line.reason]:[])]);
 const by=new Map<string,[string,string,number,number]>();if(priced)for(const line of lines)if(line.tax){const key=`${line.tax} ${line.rate}`,held=by.get(key)||[line.tax,line.rate,0,0];held[2]+=Number(line.amount);held[3]+=Number(line.taxAmount);by.set(key,held)}
 const standing=extra.standing as Row|undefined,totals:[string,string][]=priced?[['Total excluding tax',amount(row.net)],['Tax',amount(row.tax)],[`Total including tax ${row.currency||own}`,amount(row.total)],...(standing&&(standing.credited!==NONE||standing.paid!==NONE)?[...(standing.credited!==NONE?[['Credited',amount(standing.credited)]]:[]),...(standing.paid!==NONE?[['Paid',amount(standing.paid)]]:[]),['Still to pay',amount(standing.open)]] as [string,string][]:[])]:[];
 if(kind==='transfer')facts.splice(1,1,['From site',branch(row.site)],['To site',branch(row.to)]);
 return <Letter {...same} facts={facts} heads={heads} rows={rows} taxes={[...by.values()].map(([tax,rate,net,amount])=>[tax,quantity(rate),exact(net),exact(amount)])} totals={totals} note={row.description||undefined}/>;
}
