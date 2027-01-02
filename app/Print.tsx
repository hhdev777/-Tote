// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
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
/** An ordinary word or number is never cut in two: a column is at least as wide as its longest one. Only longer ones may break: capitals are wide, so they count for more. */
const breadth=(word:string)=>[...word].reduce((sum,one)=>sum+(/[MW]/.test(one)?1.7:/[A-Z]/.test(one)?1.25:1),0);
const words=(cell:Cell,columns:number)=>typeof cell==='string'?cell.split(/(\s+)/).map((word,at)=>word.length>1&&breadth(word)<=(columns>12?9:16)&&word.trim()?<span key={at} className="pr-word">{word}</span>:word):cell;
const Lines=({heads,rows,total,sums,counted}:{heads:Head[];rows:Line[];/** The line under everything. */total?:Cell[];/** Which lines are totals themselves. */sums?:(at:number)=>boolean;/** The column to write in by hand. */counted?:number})=><><tbody>{rows.map((row,at)=>typeof row==='string'?<tr key={at} className="pr-break"><td colSpan={heads.length}>{row}</td></tr>:<tr key={at} className={sums?.(at)?'pr-sum':undefined}>{row.map((cell,i)=><td key={i} className={[heads[i][1]&&'pr-n',i===counted&&'pr-count',whole(cell,heads.length)&&'pr-keep'].filter(Boolean).join(' ')||undefined}>{whole(cell,heads.length)?cell:words(cell,heads.length)}</td>)}</tr>)}</tbody>{total&&<tbody><tr className="pr-all">{total.map((cell,i)=><td key={i} className={heads[i][1]?'pr-n':undefined}>{cell}</td>)}</tr></tbody>}</>;
const Band=({heads}:{heads:Head[]})=><tr className="pr-band">{heads.map(([label,right])=><th key={label} className={right?'pr-n':undefined}>{label}</th>)}</tr>;
/** A list: its title and date and the names of the columns on every page, what was asked for, and the total at the end. */
export function Report({title,asked=[],heads,rows,total,sums}:{title:string;asked?:[string,string][];heads:Head[];rows:Line[];total?:Cell[];sums?:(at:number)=>boolean}){
 const {boot}=useSession(),now=new Date();return <div className={'pr'+(heads.length>12?' pr-many':'')}><Paper wide={heads.length>7}/>
  <div className="pr-cover"><img src={boot.company!.logo||'/assets/tote-logo.png'} alt=""/><div><h1>{title}</h1><p>{`${now.toLocaleDateString('en-GB')} ${now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}, printed by ${boot.user!.name}`}</p></div></div>
  {asked.length>0&&<table className="pr-asked"><thead><tr className="pr-band"><th colSpan={2}>Selection criteria</th></tr></thead><tbody>{asked.map(([label,value])=><tr key={label}><td>{label}</td><td>{value}</td></tr>)}</tbody></table>}
  <table className="pr-lines"><thead><tr className="pr-page"><th colSpan={heads.length}><span>{long()}</span>{title}</th></tr><tr className="pr-gap"><th colSpan={heads.length}/></tr><Band heads={heads}/></thead><Lines {...{heads,rows,total,sums}}/></table>{!rows.length&&<p>Nothing was found.</p>}</div>
}
/** A letter: the company, the address in the window of the envelope, the facts, the lines, and the totals at the foot. */
export function Letter({title,number,site,to,facts,heads,rows,total,taxes,totals,note,counted,signs}:{/** Who signs at its foot. */signs?:string[];title:string;number?:string;site?:string;to?:Row;facts:[string,string|undefined|false][];heads:Head[];rows:Cell[][];total?:Cell[];taxes?:Cell[][];totals?:[string,string][];note?:string;counted?:number}){
 const {boot}=useSession(),company=boot.company!,branch=boot.sites!.find(one=>one.code===site);
 return <div className="pr pr-letter"><Paper name={[title,number].filter(Boolean).join(' ')}/><div className="pr-head"><div className="pr-from"><img src={company.logo||'/assets/tote-logo.png'} alt=""/><div><b>{company.legalName}</b>{[branch&&`${branch.name} branch`,branch?.address||company.address,branch?.phone||company.phone,company.email,company.taxNumber&&`Tax number ${company.taxNumber}`].filter(Boolean).map(line=><span key={line}>{line}</span>)}</div></div><div className="pr-name"><h1>{title}</h1>{number&&<b>{number}</b>}</div></div>
  <div className="pr-who"><address>{to&&<><b>{to.name}</b>{[to.address,to.phone,to.email,to.taxNumber&&`Tax number ${to.taxNumber}`].filter(Boolean).map((line:string)=><span key={line}>{line}</span>)}</>}</address><dl className="pr-facts">{facts.filter(fact=>fact[1]).map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl></div>
  <table className="pr-lines"><thead><Band heads={heads}/></thead><Lines {...{heads,rows,total,counted}}/></table>
  <div className="pr-foot"><div>{!!taxes?.length&&<table><thead><Band heads={[['Tax'],['Rate %',true],['Excluding tax',true],['Tax amount',true]]}/></thead><Lines heads={[['Tax'],['Rate %',true],['Excluding tax',true],['Tax amount',true]]} rows={taxes}/></table>}{note&&<p>{note}</p>}</div>
   <div>{!!totals?.length&&<table className="pr-totals"><tbody>{totals.map(([label,value],at)=><tr key={label} className={at===totals.length-1?'pr-all':undefined}><td>{label}</td><td>{value}</td></tr>)}</tbody></table>}</div></div>
  {signs&&<div className="iv-sign">{signs.map(who=><span key={who}>{who}:<i/></span>)}</div>}
  <p className="pr-legal">{[company.legalName,company.registrationNumber&&`Registration number ${company.registrationNumber}`,company.taxNumber&&`Tax number ${company.taxNumber}`].filter(Boolean).join(' - ')}</p></div>
}

/** The logo and the company, as at the top of its own forms. */
const From=({site,phone=true}:{site:string;phone?:boolean})=>{const {boot}=useSession(),company=boot.company!,branch=boot.sites!.find(one=>one.code===site);return <><img src={company.logo||'/assets/tote-logo.png'} alt=""/><div className="iv-from"><h2>{company.legalName}</h2>{[branch?.address||company.address,company.email,phone&&(branch?.phone||company.phone)].filter(Boolean).map(line=><p key={String(line)}>{line}</p>)}{company.website&&<strong>{company.website}</strong>}</div></>};
/** Whom to call about what was sold. */
const Calls=()=>{const {boot}=useSession(),company=boot.company!;return <>{company.installPhone&&<p>{`For item installation, please call: ${company.installPhone}`}</p>}{company.deliveryPhone&&<p>{`For delivery of item, please call: ${company.deliveryPhone}`}</p>}</>};
const clock=()=>new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
/** The delivery note: its facts beside the customer, the goods without prices, and room for the three who sign. */
function DeliveryNote({row,extra}:{row:Row;extra:Row}){
 const {boot}=useSession(),company=boot.company!,to=(extra.party||{}) as Row,site=boot.sites!.find(one=>one.code===row.site)?.name||row.site;
 return <div className="pr iv dn"><Paper name={`Delivery note ${row.number}`}/><header className="iv-head"><From site={row.site}/><div className="iv-name"><h1>DELIVERY NOTE</h1></div></header>
  <div className="iv-who"><dl>{([['Entry no',row.number],['Order no',row.order],['Delivery date',day(row.date)],['Delivery mode',row.more?.mode||''],['Carrier',row.more?.carrier||''],['Shipment site',site],['Printed',`${day(new Date().toLocaleDateString('sv-SE'))} ${clock()}`]] as [string,string][]).map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl>
   <section><dl>{([['Name',to.name||row.partyName],['Email ID',to.email],['Cell No',to.phone],['Address',to.address]] as [string,string][]).map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl><strong>{row.party}</strong></section></div>
  <table className="dn-lines"><thead><tr><th>Product</th><th/><th>Customer Reference</th><th/><th>Quantity</th></tr></thead><tbody>{(row.lines as Row[]).map((line,at)=><tr key={at}><td>{line.product}</td><td>{line.description}{line.sample&&<small>Free sample</small>}{lots(line)}</td><td>{at?'':row.reference}</td><td>{unitOf(line)}</td><td>{quantity(line.quantity)}</td></tr>)}</tbody></table>
  <div className="iv-foot"><div><Calls/>{row.description&&<p>{row.description}</p>}</div><div className="dn-terms">{company.invoiceTerms&&<p>{company.invoiceTerms}</p>}{company.supportPhone&&<p>{`For general or service complaints, please contact customer support at ${company.supportPhone}`}</p>}</div></div>
  <div className="dn-sign"><span>Warehouse keeper</span><i/><span>Driver</span><span>Customer</span></div></div>
}
const ONES=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'],TENS=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'],GROUPS=['','Thousand','Million','Billion','Trillion','Quadrillion'];
/** An amount in words, to the last figure it has. */
export function inWords(value:string,code:string){
 const [whole,part='']=value.replace('-','').split('.'),digits=whole.padStart(Math.ceil(whole.length/3)*3,'0'),said:string[]=[],cents=part.replace(/0+$/,'').padEnd(2,'0');
 for(let at=0;at<digits.length;at+=3){const three=Number(digits.slice(at,at+3)),rest=three%100;if(three)said.push(...[three>99&&`${ONES[Math.floor(three/100)]} Hundred`,rest>19?[TENS[Math.floor(rest/10)],ONES[rest%10]].filter(Boolean).join('-'):ONES[rest],GROUPS[digits.length/3-1-at/3]].filter(Boolean) as string[])}
 let name=code;try{name=code==='NGN'?'Naira':new Intl.DisplayNames('en',{type:'currency'}).of(code)||code}catch{}
 return `${said.join(' ')||'Zero'} ${name}${Number(cents)?` and ${cents}/1${'0'.repeat(cents.length)}`:''} Only`;
}
/** The receipt of a payment, with its amount in words. */
export function PaymentReceipt({row,extra}:{row:Row;extra:Row}){
 const {boot}=useSession(),to=(extra.party||{}) as Row,code=row.currency||boot.company!.currency,out=row.kind==='ppayment',bills=((extra.related||[]) as Row[]).filter(one=>one.kind===(out?'pinvoice':'invoice')).map(one=>one.number).join(', ');
 const facts=(rows:[string,string|undefined][])=><dl>{rows.map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl>;
 return <div className="pr iv rc"><Paper name={`${out?'Payment slip':row.refund?'Refund receipt':'Payment receipt'} ${row.number}`}/><header className="iv-head"><From site={row.site} phone={false}/></header>
  {facts([['Print date',day(new Date().toLocaleDateString('sv-SE'))],['Time',clock()]])}<h1>{out?'Payment Slip':row.refund?'Refund Receipt':'Payment Receipt'}</h1>
  <div className="rc-facts">{facts([['Receipt number:',row.number],['Receipt date:',day(row.date)],[out?'Supplier':'Customer',to.name||row.partyName],['Cell number',to.phone]])}{facts([['Description',row.description||row.reference||'']])}</div>
  <table className="rc-lines"><thead><tr><th>Type</th><th>Invoice Number</th><th>Amount</th></tr></thead><tbody>{((extra.lines||[{bills:bills?[bills]:[],order:row.order,amount:row.amount}]) as Row[]).map((line,at)=><tr key={at}><td>{row.method}</td><td>{line.bills.join(', ')||(line.order?`Order ${line.order}`:'')}</td><td>{amount(line.amount)}</td></tr>)}</tbody></table>
  <dl className="rc-total"><dt>Total amount</dt><dd>{`${amount(row.amount)} ${code}`}</dd><dt>Amount in words</dt><dd>{inWords(row.amount,code)}</dd></dl>
  <div className="iv-sign"><p>{`Prepared by: ${row.createdBy?.toUpperCase()||''}`}</p><span>Signature<i/></span></div></div>
}
/** The invoice, laid out as the company's own form: four boxes at the top, who it is sold to, one ruled table down the page, and the signatures. Rates and amounts include the tax, so the lines add up to the total. A credit memo has the same form. */
function Invoice({row,extra}:{row:Row;extra:Row}){
 const {boot}=useSession(),company=boot.company!,to=(extra.party||{}) as Row,code=row.currency||company.currency,standing=extra.standing as Row|undefined,near=(extra.related||[]) as Row[],credit=row.kind==='credit',move=row.move||near.find(one=>one.number===row.back)?.move,moved=near.find(one=>one.number===move);
 const box=(label:string,value:string)=><div><span>{label}</span><b>{value||'-'}</b></div>,heads=['Product','Description','Quantity','Rate','Site','Amount'],shown=(value:number)=>amount((Math.round(value*1e4)/1e4).toFixed(4));
 const sums:[string,string][]=[['VAT:',amount(row.tax)],['Total:',amount(row.total)],...(standing&&(standing.credited!==NONE||standing.paid!==NONE)?[...(standing.credited!==NONE?[['Credited:',amount(standing.credited)]]:[]),...(standing.paid!==NONE?[['Paid:',amount(standing.paid)]]:[]),['Still to pay:',amount(standing.open)]] as [string,string][]:[])];
 return <div className="pr iv"><Paper name={`${credit?'Credit memo':'Invoice'} ${row.number}`}/>
  <header className="iv-head"><From site={row.site}/><div className="iv-name"><h1>{credit?'Credit memo':'Invoice'}</h1><div className="iv-boxes">{box('Date',day(row.date))}{box(credit?'Credit Memo Number:':'Invoice Number:',row.number)}{credit?box('Return Number:',row.back):box('Order Number:',row.order)}{box('Delivery Number:',move)}</div></div></header>
  <div className="iv-who"><section><h3>Sold to</h3><div><p>{to.name||row.partyName}</p>{to.address&&<p>{to.address}</p>}{to.phone&&<strong>{to.phone}</strong>}{to.taxNumber&&<p>{`TIN: ${to.taxNumber}`}</p>}<em>{moved?.date?`Delivered: ${day(moved.date)}`:''}</em></div></section><dl>{([['RC #:',company.registrationNumber],['TIN:',company.taxNumber],['Sales rep:',row.createdBy?.toUpperCase()],['Invoice:',credit&&row.bill],['Payment term:',extra.terms],['Due date:',row.due&&day(row.due)],['Reference:',row.reference]] as [string,string|undefined|false][]).filter(one=>one[1]).map(([label,value])=>[<dt key={label}>{label}</dt>,<dd key={label+'='}>{value}</dd>])}</dl></div>
  <table className="iv-lines"><thead><tr>{heads.map(head=><th key={head}>{head}</th>)}</tr></thead><tbody>{(row.lines as Row[]).map((line,at)=>{const worth=Number(line.amount)+Number(line.taxAmount);return <tr key={at}><td>{line.product}</td><td>{line.description}{line.sample&&<small>Free sample</small>}{lots(line)}</td><td>{`${quantity(line.quantity)} ${unitOf(line)}`}</td><td>{line.sample?'Free':shown(worth/Number(line.quantity))}</td><td>{row.site}</td><td>{shown(worth)}</td></tr>})}<tr className="iv-rest">{heads.map(head=><td key={head}/>)}</tr></tbody></table>
  <div className="iv-foot"><div><Calls/>{Number(row.tax)>0&&<p>Rates and amounts include VAT.</p>}{row.description&&<p>{row.description}</p>}{company.invoiceTerms&&<p className="iv-terms">{company.invoiceTerms}</p>}{company.supportPhone&&<p className="iv-terms">{`For after sales service issues, please call ${company.supportPhone}`}</p>}</div><table><tbody>{sums.map(([label,value])=><tr key={label}><td>{label}</td><td>{value}</td><td>{code}</td></tr>)}</tbody></table></div>
  <div className="iv-sign"><span>Warehouse Signature:<i/></span><span>Customer Signature:<i/></span></div></div>
}

/** What each document is called on paper. */
const TITLES:Record<string,string>={quote:'Quote',order:'Order acknowledgment',delivery:'Delivery note',return:'Return note',invoice:'Invoice',credit:'Credit memo',payment:'Payment receipt',request:'Purchase request',porder:'Purchase order',receipt:'Receipt note',preturn:'Return note',pinvoice:'Invoice control note',pcredit:'Credit memo control note',ppayment:'Payment slip',stockin:'Miscellaneous receipt',stockout:'Miscellaneous issue',transfer:'Transfer note',count:'Stock count list',expense:'Payment slip'};
const NONE='0.0000',exact=(value:number)=>amount((Math.round(value*1e4)/1e4).toFixed(4)),unitOf=(line:Row)=>line.pack==='box'?`${line.unit} of ${line.size}`:line.unit;
const lots=(line:Row)=>(line.lots||[]).filter((lot:Row)=>lot.lot).map((lot:Row)=><small key={lot.lot}>{`Batch ${lot.lot}, expires ${day(lot.expiry)}: ${quantity(lot.quantity)}`}</small>);
/** Any document, on paper. What it holds follows the standard printed forms: prices on quotes, orders and invoices, none on what goes with the goods. */
export function PrintDocument({row,extra,numbers,title}:{/** Another name for the paper, such as a proforma. */title?:string;row:Row;extra:Row;/** The name of its number and its party. */numbers:{number:string;party:string}}){
 const {boot}=useSession(),own=boot.company!.currency,branch=(code:string)=>{const name=boot.sites!.find(one=>one.code===code)?.name;return name?`${name} (${code})`:code},kind=row.kind as string,lines:Row[]=row.lines||[],same={title:title||TITLES[kind],number:row.number as string,site:row.site as string,to:extra.party as Row|undefined};
 const facts:[string,string|undefined|false][]=[['Date',day(row.date)],[numbers.party||'Site',row.party||branch(row.site)],['Reference',row.reference],['Valid until',row.valid&&day(row.valid)],['Order no.',kind==='quote'||kind==='request'?'':row.order],['Delivery no.',row.move],['Return no.',row.back],['Invoice no.',row.bill&&['credit','pcredit'].includes(kind)&&row.bill],['Payment term',extra.terms],['Due date',row.due&&day(row.due)],['Currency',!row.from&&row.currency]];
 if(row.from)facts.splice(1,1,['From site',branch(row.site)],['Head office',row.partyName?.replace(' (head office)','')]);
 if(kind==='invoice'||kind==='credit')return <Invoice row={row} extra={extra}/>;
 if(kind==='delivery')return <DeliveryNote row={row} extra={extra}/>;
 if(kind==='payment'||kind==='ppayment')return <PaymentReceipt row={row} extra={extra}/>;
 if(kind==='expense')return <Letter {...same} facts={[['Date',day(row.date)],['Site',branch(row.site)],['Paid by',row.method],['Reference',row.reference],['Cash register',row.register],['Currency',row.currency]]} heads={[['Account'],['Description'],['Amount',true]]} rows={[[`${row.account} ${row.accountName}`,row.description,amount(row.amount)]]} totals={[['Total '+(row.currency||own),amount(row.amount)]]}/>;
 if(kind==='count'){
  const open=row.state==='Open',batches=lines.some(line=>line.lot);
  return <Letter {...same} facts={[['Date',day(row.date)],['Stock site',branch(row.site)],['Status',open?'Being counted':row.state],['Description',row.description]]} counted={open?batches?6:4:undefined} heads={[['Product'],['Description'],...(batches?[['Batch'],['Expiry date']] as Head[]:[]),['Unit'],['In stock',true],['Counted',true],['Difference',true]]} rows={lines.map(line=>[line.product,line.description,...(batches?[line.lot,line.expiry&&day(line.expiry)]:[]),line.unit,quantity(line.stock)||'0',line.counted?quantity(line.counted)||'0':'',line.variance?quantity(line.variance)||'0':''])}/>;
 }
 const priced=row.total!==undefined&&row.net!==undefined&&!row.from,less=priced&&lines.some(line=>line.discount!==NONE&&!line.sample),reasons=lines.some(line=>line.reason);
 const heads:Head[]=[['Product'],['Description'],['Quantity',true],['Unit'],...(less?[['Gross price',true],['Disc. %',true]] as Head[]:[]),...(priced?[['Net price',true],['Tax %',true],['Amount - tax',true]] as Head[]:[]),...(reasons?[['Reason']] as Head[]:[])];
 const rows=lines.map(line=>[line.product,<>{line.description}{line.sample&&<small>Free sample</small>}{lots(line)}</>,quantity(line.quantity),unitOf(line),...(less?[line.sample?'':amount(line.grossPrice),line.sample?'':quantity(line.discount)]:[]),...(priced?[line.sample?'Free':amount(line.netPrice),quantity(line.rate),amount(line.amount)]:[]),...(reasons?[line.reason]:[])]);
 const by=new Map<string,[string,string,number,number]>();if(priced)for(const line of lines)if(line.tax){const key=`${line.tax} ${line.rate}`,held=by.get(key)||[line.tax,line.rate,0,0];held[2]+=Number(line.amount);held[3]+=Number(line.taxAmount);by.set(key,held)}
 const standing=extra.standing as Row|undefined,totals:[string,string][]=priced?[['Total excluding tax',amount(row.net)],['Tax',amount(row.tax)],[`Total including tax ${row.currency||own}`,amount(row.total)],...(standing&&(standing.credited!==NONE||standing.paid!==NONE)?[...(standing.credited!==NONE?[['Credited',amount(standing.credited)]]:[]),...(standing.paid!==NONE?[['Paid',amount(standing.paid)]]:[]),['Still to pay',amount(standing.open)]] as [string,string][]:[])]:[];
 if(kind==='transfer')facts.splice(1,1,['From site',branch(row.site)],['To site',branch(row.to)]);
 return <Letter {...same} facts={facts} heads={heads} rows={rows} taxes={[...by.values()].map(([tax,rate,net,amount])=>[tax,quantity(rate),exact(net),exact(amount)])} totals={totals} note={row.description||undefined} signs={kind==='return'?['Warehouse Signature','Customer Signature']:undefined}/>;
}
