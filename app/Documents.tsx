'use client';
import {useState} from 'react';
import flow from '../lib/kinds.json';
import {amount,api,day,quantity,typed,useLoad,useSave,useSession} from './api';
import {crumbsOf} from './menu';
import {Choice,Fields,Group,Jump,Message,Page,Section,Table,Text,Tick,type Button,type Column,type Rail} from './parts';
import ToteSidebar from './ToteSidebar';

type Row=Record<string,any>;
/** The names Tote gives the parts of each document, on its own screen. */
type Words={code:string;title:string;list:string;site:string;number:string;date:string;party:string;quantity:string};
const words=(code:string,title:string,list:string,site:string,number:string,date:string,party:string,quantity:string):Words=>({code,title,list,site,number,date,party,quantity});
export const DOCUMENTS:Record<string,Words>={
 quote:words('QUOTES','Sales quote','Quotes','Sales site','Quote no.','Date','Customer','Quantity'),
 order:words('ORDERS','Order management','Orders','Sales site','Number','Date','Sold-to','Ordered qty.'),
 delivery:words('DELIVERIES','Delivery','Deliveries','Shipment site','Delivery no.','Shipment','Ship-to','Delivered qty.'),
 return:words('RETURNS','Customer return management','Returns','Receiving site','Return no.','Return date','Ship-to','Returned qty.'),
 invoice:words('INVOICES','Sales invoice','Invoices','Sales site','Invoice no.','Date','Bill-to customer','Invoiced qty.'),
 credit:words('CREDITS','Credit memo','Credit memos','Sales site','Credit memo no.','Date','Bill-to customer','Credited qty.'),
 payment:words('PAYMENTS','Payment/Receipt','Payments','Site','Payment no.','Accounting date','BP',''),
 request:words('REQUESTS','Purchase request','Purchase requests','Request site','Request no.','Request date','','PUR quantity'),
 porder:words('PURCHASE_ORDERS','Purchase order','Purchase orders','Order site','Order no.','Order date','Supplier','Ordered qty.'),
 receipt:words('RECEIPTS','Purchase receipt','Receipts','Receiving site','Receipt','Receipt date','Supplier','Quantity'),
 preturn:words('PURCHASE_RETURNS','Purchase return','Purchase returns','Return site','Return no.','Return date','Supplier','Returned qty.'),
 pinvoice:words('PURCHASE_INVOICES','Purchase invoice','Purchase invoices','Invoice site','Invoice no.','Accounting date','Supplier','Invoiced qty.'),
 pcredit:words('PURCHASE_CREDITS','Purchase credit memo','Purchase credit memos','Invoice site','Credit memo no.','Accounting date','Supplier','Credited qty.'),
 ppayment:words('SUPPLIER_PAYMENTS','Supplier payment','Payments','Site','Payment no.','Accounting date','BP',''),
 stockin:words('STOCK_IN','Miscellaneous receipt','Receipts','Stock site','Entry','Allocation date','','Quantity'),
 stockout:words('STOCK_OUT','Miscellaneous issue','Issues','Stock site','Entry','Allocation date','','Quantity'),
};
const KINDS=flow.kinds as Record<string,{key:string;title:string;side:string;role:string}>,SIDES=flow.sides as Record<string,Record<string,string>>;
export const keyOf=(kind:string)=>KINDS[kind].key;
const NOTHING='0.0000',today=()=>new Date().toLocaleDateString('sv-SE'),number=(value:string)=>Number(typed(value||'0')),money=(value:number)=>amount((Math.round(value*1e4)/1e4).toFixed(4));
const some=(row:Row,done:string)=>row.lines.some((line:Row)=>line[done]!==NOTHING),left=(row:Row,done:string)=>row.lines.some((line:Row)=>line[done]!==line.quantity);
/** Where a document stands, in Tote's words. */
export function statusOf(row:Row):string{
 switch(KINDS[row.kind].role){
  case 'first':return row.order?'Totally ordered':'Not ordered';
  case 'order':return row.closed?'Closed':row.category!=='Normal'?(row.bill?'Invoiced':'Not invoiced'):!some(row,'delivered')?'Not delivered':left(row,'delivered')?'Partially delivered':'Totally delivered';
  case 'move':return row.bill?'Invoiced':row.validated?'Validated':'Not validated';
  case 'back':return row.credit?'Credited':row.deducted?'Taken off the invoice':'Waiting for a credit memo';
  case 'stock':return 'Done';
 }
 if(row.askedDiscount?.state==='Waiting')return 'Discount to approve';
 return row.posted?'Posted':KINDS[row.kind].role==='pay'?'Entered':'Not posted';
}
const LINE={product:'',pack:'unit',quantity:'',grossPrice:'',discount:'',sample:false,lot:'',expiry:''},READ:Record<string,string[]>={};
// Prices are worked out in ten-thousandths, rounded as the server does, so that the list price here is the one it accepts
const UNIT=BigInt(10000),TWO=BigInt(2),parts=(value:string)=>{const [whole,part='']=value.split('.');return BigInt(whole+part.padEnd(4,'0').slice(0,4))},write=(value:bigint)=>`${value/UNIT}.${String(value%UNIT).padStart(4,'0')}`;
/** The price of a unit or a box in the currency of the document. */
export function listPrice(product:Row|undefined,pack:string,rate:string):string{
 if(!product?.price||!rate)return '';const own=pack==='box'?(product.boxPrice?parts(product.boxPrice):parts(product.price)*BigInt(product.boxSize)):parts(product.price),by=parts(rate);
 return write((own*UNIT*TWO+by)/(by*TWO));
}
const lotsOf=(line:Row)=>(line.lots||[]).filter((lot:Row)=>lot.lot).map((lot:Row)=>`${lot.lot} (${day(lot.expiry)}): ${quantity(lot.quantity)}`).join(', ');
/** The company at the top of what is printed. */
export function PrintHead({site}:{site?:string}){
 const {boot}=useSession(),company=boot.company!,branch=boot.sites?.find(one=>one.code===site);
 return <div className="cw-print"><img src={company.logo||'/assets/tote-logo.png'} alt=""/><div><b>{company.legalName}</b>{[branch&&`${branch.name} branch`,company.address,company.phone,company.taxNumber&&`Tax number ${company.taxNumber}`].filter(Boolean).map(line=><span key={String(line)}>{line}</span>)}</div></div>
}
/** One screen for every document: the records on the left, the open one or a new one on the right. */
export default function Documents({kind}:{kind:string}){
 const {key,role,side:sideName}=KINDS[kind],side=SIDES[sideName],word=DOCUMENTS[kind],{boot,can,go,params,picked}=useSession(),company=boot.company!,own=company.currency,sites=boot.sites!.filter(one=>one.active),branch=(code?:string)=>boot.sites!.find(one=>one.code===code)?.name||'';
 const [asking,setAsking]=useState<{percent:string;reason:string}|null>(null),[note,setNote]=useState('');
 const list=useLoad<{total:number;documents:Row[]}>('documents.list',{kind}),rows=list.data?.documents||[],create=can(key+'.create'),isNew=create&&(params.has('new')||!!list.data&&!rows.length),open=isNew?'':params.get('number')||rows[0]?.number||'';
 const got=useLoad<{document:Row}>(open?'documents.get':null,{kind,number:open}),row=got.data?.document.number===open?got.data!.document:undefined,change=!!row&&can(key+'.modify')&&(role==='first'?!row.order:role==='order'&&!row.closed&&!row.bill&&row.paid===NOTHING&&!some(row,'delivered')),edit=isNew||change;
 const choices=useLoad<Row>(edit?'choices':null,{kind}),from:Row[]=choices.data?.from||[],products:Row[]=choices.data?.products||[],parties:Row[]=choices.data?.parties||[];
 const [draft,setDraft]=useState<Row|null>(null),[done,setDone]=useState(''),{error,busy,save,setError}=useSave(),place=isNew?'new '+(params.get('from')||''):open,[drawn,setDrawn]=useState(place);
 if(drawn!==place){setDrawn(place);setDraft(null);setError('');setAsking(null);setNote('')}
 const read=READ[boot.user!.id+kind]||=[];if(row&&read[0]!==open)read.splice(0,read.length,open,...read.filter(other=>other!==open).slice(0,9));

 // What is typed, on top of what the record holds or a new one starts with
 const linesOf=(source?:Row)=>source?.lines?.length&&(role==='order')?source.lines.map((line:Row)=>({...LINE,product:line.product,pack:line.pack,quantity:quantity(line.quantity),grossPrice:amount(line.grossPrice??listPrice(products.find(p=>p.code===line.product),line.pack,'1.0000'))})):[LINE];
 const start=():Row=>row?{party:row.party,date:row.date,reference:row.reference,valid:row.valid||'',category:row.category,currency:row.currency,lines:row.lines?.map((line:Row)=>({product:line.product,pack:line.pack,sample:line.sample,quantity:quantity(line.quantity),grossPrice:amount(line.grossPrice),discount:line.discount===NOTHING?'':quantity(line.discount)}))}
  :{party:'',date:today(),reference:'',valid:'',category:'Normal',description:'',currency:own,site:(picked.length===1?sites.find(one=>one.code===picked[0]):null)?.code||(sites.find(one=>one.code===company.site)||sites[0])?.code||'',batches:{},source:params.get('from')||'',lines:linesOf(from.find(one=>one.number===params.get('from'))),taken:{},reasons:{},update:false};
 const now=draft||start(),set=(more:Row)=>{setDraft({...now,...more});setDone('')},source=from.find(one=>one.number===now.source),put=(at:number,more:Row)=>set({lines:now.lines.map((line:Row,i:number)=>i===at?{...line,...more}:line)});
 const priced=role==='first'&&kind!=='request'||role==='order',typing=priced||kind==='request'||role==='stock',fixed=role==='order'&&kind==='order'&&!!source,party=parties.find(one=>one.code===(fixed?source!.party:now.party));
 const site=row?.site||source?.site||now.site,currency=row&&!draft?row.currency||own:source?.currency||now.currency||own,held=(line:Row)=>products.find(p=>p.code===line.product)?.held?.[site];
 const rateOn=(code:string,date:string):string=>code===own?'1.0000':row&&row.currency===code&&row.date===date?row.rate:(choices.data?.currencies?.find((one:Row)=>one.code===code)?.rates||[]).filter((one:Row)=>one.from<=date).at(-1)?.rate||'',worth=rateOn(now.currency||own,now.date);
 // A list price follows the currency and its rate; a price typed by hand stays
 const reprice=(more:Row)=>{const next={...now,...more},rate=rateOn(next.currency,next.date);return {...more,lines:now.lines?.map((line:Row)=>{const product=products.find(p=>p.code===line.product);return priced&&!line.sample&&typed(line.grossPrice)&&number(line.grossPrice)===Number(listPrice(product,line.pack,worth))?{...line,grossPrice:amount(listPrice(product,line.pack,rate))}:line})}};
 const customer=sideName==='sale',discounts=!customer||can('discounts.validate');
 const sum=(line:Row)=>{const net=number(line.quantity)*number(line.grossPrice)*(1-number(line.discount)/100);return line.quantity&&line.grossPrice&&!Number.isNaN(net)?net:null},rate=(line:Row)=>Number(choices.data?.taxes?.find((tax:Row)=>tax.rule===party?.taxRule&&tax.level&&tax.level===products.find(p=>p.code===line.product)?.taxLevel)?.rate||0);
 const net=priced&&edit?now.lines.reduce((all:number,line:Row)=>all+(sum(line)||0),0):0,tax=priced&&edit?now.lines.reduce((all:number,line:Row)=>all+(sum(line)||0)*rate(line)/100,0):0;
 const part=(line:Row)=>now.taken?.[line.line]??(role==='move'?quantity(line.left):''),paying=now.amount??(source?.left?amount(source.left):'');

 const move=(rest:Record<string,string>)=>{setDone('');go(word.code,rest)};
 const again=async()=>{await Promise.all([list.load(),got.load()])};
 const send=()=>save(async()=>{
  const taken=(source?.lines||[]).filter((line:Row)=>part(line)&&number(part(line))!==0).map((line:Row)=>({line:line.line,quantity:typed(part(line)),...(line.expiry?now.batches[line.line]:{}),...(role==='back'?{reason:now.reasons[line.line]||''}:{})}));
  const body:Row={date:now.date,reference:now.reference,...(row?{number:row.number}:{})};
  if(typing){body.lines=now.lines.map((line:Row)=>({product:line.product,pack:line.pack,quantity:typed(line.quantity),grossPrice:typed(line.grossPrice),discount:typed(line.discount),sample:!!line.sample,lot:line.lot||'',expiry:line.expiry||''}));if(!row)body.site=now.site}
  if(priced)Object.assign(body,{party:now.party,valid:now.valid,category:now.category,currency:now.currency});if(role==='order'&&now.source)body.first=now.source;if(role==='stock')body.description=now.description;
  if(role==='move')Object.assign(body,{order:now.source,lines:taken});if(role==='back')Object.assign(body,{move:now.source,lines:taken,updateOrder:now.update});if(role==='bill')body[source!.role]=now.source;
  if(role==='credit')Object.assign(body,{[source!.role]:now.source,lines:taken});if(role==='pay')Object.assign(body,{order:now.source,refund:!!source!.refund,amount:typed(paying)});
  const made=(await api('create',{kind,...body})).document;setDraft(null);await list.load();if(row)await got.load();else go(word.code,{number:made.number});setDone(row?`${made.number} is saved`:`${made.number} is created`)});
 const act=(action:string,said:string)=>()=>save(async()=>{await api(action,{kind,number:open});setDraft(null);await again();setDone(`${open} is ${said}`)});
 const remove=()=>save(async()=>{await api('delete',{kind,number:open});go(word.code);setDraft(null);await list.load();setDone(`${open} is deleted`)});

 const ask=()=>save(async()=>{await api('discount.ask',{number:open,percent:typed(asking!.percent),reason:asking!.reason});setAsking(null);await again();setDone('The discount waits for approval')});
 const decide=(approve:boolean)=>()=>save(async()=>{await api('discount.decide',{number:open,approve,note});setNote('');await again();setDone(approve?'The discount is approved':'The discount is refused')});
 const asked=row?.askedDiscount;

 // What can be made from it, and what can be done to it
 const buttons:Button[]=[],next=(role:string,label:string,when:boolean)=>{const to=side?.[role];if(row&&when&&to&&can(keyOf(to)+'.create'))buttons.push({label,run:()=>go(DOCUMENTS[to].code,{new:'1',from:open})})};
 if(row&&!draft){
  if(role==='first')next('order','Order',!row.order);
  if(role==='order'){next('move',sideName==='sale'?'Delivery':'Receipt',row.category==='Normal'&&!row.closed&&left(row,'delivered'));next('bill','Invoice',row.category!=='Normal'&&!row.bill);const owed=number(row.total)-number(row.reduced)-number(row.paid);next('pay',owed<0?'Refund':'Payment',Math.abs(owed)>1e-6);if(can(key+'.modify')&&row.category==='Normal'&&!row.closed&&left(row,'delivered'))buttons.push({label:'Close order',run:act('close','closed'),ask:'What is not delivered will not be delivered or paid. This cannot be undone. Close the order?'})}
  if(role==='move'){if(!row.validated&&can(key+'.validate'))buttons.push({label:'Validation',run:act('validate','validated'),ask:'The goods leave the stock, and the delivery can no longer be deleted. Validate it?'});next('bill','Invoice',row.validated&&!row.bill&&left(row,'deducted'));next('back','Return',row.validated&&left(row,'returned'))}
  if(role==='back')next('credit','Credit memo',!row.deducted&&!row.credit);
  if(role==='bill')next('credit','Credit memo',left(row,'credited'));
  if(kind==='invoice'&&!row.posted&&!some(row,'credited')&&!['Waiting','Approved'].includes(asked?.state)&&!asking&&can('discounts.create'))buttons.push({label:'Ask for a discount',run:()=>setAsking({percent:'',reason:''})});
  if(asked?.state==='Waiting'&&can('discounts.validate')&&(asked.by!==boot.user!.username||boot.user!.role==='Administrator'))buttons.push({label:'Approve discount',main:true,run:decide(true),ask:`${quantity(asked.percent)}% comes off this invoice. Approve it?`},{label:'Refuse discount',run:decide(false),ask:'The invoice keeps its amount. Refuse the discount?'});
  if(['bill','credit','pay'].includes(role)&&!row.posted&&asked?.state!=='Waiting'&&can(key+'.post'))buttons.push({label:'Post',run:act('post','posted'),ask:'It goes into the accounts, and can no longer be deleted. Post it?'});
 }
 const at=rows.findIndex(one=>one.number===open),to=(index:number)=>!isNew&&index!==at&&!!rows[index]&&(()=>move({number:rows[index].number}));
 const missing=isNew&&choices.data?(typing&&!products.length?(role==='stock'?'Add a product that is managed in stock first, under Common data.':'Add a product first, under Common data.'):priced&&!parties.length?`Add a ${side.party.toLowerCase()} first, under Common data.`:!typing&&!from.length?`Nothing is waiting for a ${KINDS[kind].title.toLowerCase()}.`:''):'';
 const ready=edit&&!busy&&!!choices.data&&!missing&&(typing||!!source);
 const rail:Rail={...(create?{New:!isNew&&(()=>move({new:'1'}))}:{}),...(can(key+'.modify')?{Save:change&&!!draft&&ready&&send}:{}),...(create?{Create:isNew&&ready&&send}:{}),...(role!=='stock'&&can(key+'.delete')?{Delete:!!row&&!row.posted&&!(role==='first'&&row.order)&&!(kind==='delivery'&&row.validated)&&remove}:{}),...(create||can(key+'.modify')?{Cancel:(!!draft||isNew&&rows.length>0)&&(()=>{setDraft(null);if(isNew)move({})})}:{}),Refresh:()=>{setDraft(null);again()},Print:!!row&&!draft&&(()=>window.print())};

 const link=(label:string,to:string|undefined,value:string)=>value&&to?<Jump key={label} label={label} value={value} run={can(keyOf(to)+'.view')?()=>go(DOCUMENTS[to].code,{number:value}):undefined}/>:null,shown=row||now,name=(one:Row)=>`${one.code} ${one.name}`,withHeld=(options:[string,string][],value:string,label?:string):[string,string][]=>!value||options.some(one=>one[0]===value)?options:[[value,label||value],...options];
 const partyField=!word.party?null:priced&&edit&&!fixed?<Choice label={word.party} required width={320} options={withHeld(parties.map(one=>[one.code,name(one)]),now.party)} value={now.party} onChange={party=>set({party})}/>:<Text label={word.party} width={210} help={(row||source)?.partyName||undefined} value={(row||source)?.party||''}/>;
 const sourceTitle=role==='order'?KINDS[side.first].title:role==='move'||role==='pay'?KINDS[side.order].title:role==='back'?KINDS[side.move].title:role==='bill'?KINDS[side.move].title+' or order':'Return or invoice';
 const sourceField=isNew&&!typing||isNew&&role==='order'&&from.length?<Choice label={sourceTitle} required={!typing} width={400} empty={typing?'None':''} options={from.map(one=>[one.number,`${one.number} ${one.partyName} ${day(one.date)}${one.refund?', to refund':''}`])} value={now.source} onChange={next=>set({source:next,taken:{},reasons:{},amount:undefined,update:false,...(role==='order'?{lines:linesOf(from.find(one=>one.number===next))}:{})})}/>:null;
 const dateField=<Text label={word.date} type="date" width={150} value={shown.date===now.date||edit?now.date:shown.date} onChange={edit?date=>set(reprice({date})):undefined}/>,referenceField=<Text label={kind==='pinvoice'||kind==='pcredit'?'Source document':'Reference'} limit={60} width={200} help={edit&&(kind==='pinvoice'||kind==='pcredit')?"The supplier's own number":undefined} value={now.reference} onChange={edit?reference=>set({reference}):undefined}/>;
 const cell=(label:string,at:number,field:string)=><input className="cw-cell" inputMode="decimal" aria-label={`${label} of line ${at+1}`} value={now.lines[at][field]??''} onChange={event=>put(at,{[field]:event.target.value})}/>;
 const product:Column<Row>[]=[{label:'Product',show:line=>line.product},{label:'Description',show:line=>line.description}],unit:Column<Row>={label:'Unit',show:line=>line.pack==='box'?`${line.unit} of ${line.size}`:line.unit},found=(line:Row)=>products.find(one=>one.code===line.product);
 const packs=(line:Row,at:number)=>{const one=found(line);return one?.boxUnit?<span className="cw-pack"><Choice bare must label={`Unit of line ${at+1}`} options={line.sample?[['unit',one.unit]]:[['unit',one.unit],['box',`${one.boxUnit} of ${one.boxSize}`]]} value={line.pack} onChange={pack=>put(at,{pack,...(priced?{grossPrice:amount(listPrice(one,pack,worth))}:{})})}/></span>:one?.unit||''};
 const show=(label:string,field:string,is=amount):Column<Row>=>({label,right:true,show:line=>is(line[field])});
 const entry:Column<Row>[]=[{label:'Product',show:(line,at)=><span className="cw-pick"><Choice bare label={`Product of line ${at+1}`} options={withHeld(products.map(one=>[one.code,name(one)]),line.product)} value={line.product} onChange={code=>put(at,{product:code,pack:'unit',lot:'',expiry:'',...(priced?{grossPrice:line.sample?'0':amount(listPrice(products.find(one=>one.code===code),'unit',worth))}:{})})}/></span>},{label:unit.label,show:packs},...(priced&&customer?[{label:'Sample',show:(line:Row,at:number)=><input type="checkbox" aria-label={`Line ${at+1} is a sample`} title="Given free, by the unit" checked={!!line.sample} onChange={event=>put(at,event.target.checked?{sample:true,pack:'unit',grossPrice:'0',discount:''}:{sample:false,grossPrice:amount(listPrice(found(line),'unit',worth))})}/>}]:[]),{label:word.quantity,right:true,show:(_,at)=>cell('Quantity',at,'quantity')},
  ...(role==='stock'||priced&&customer?[{label:'In stock',right:true,title:()=>`In ${branch(site)}, in units`,show:(line:Row)=>found(line)&&(role==='stock'||found(line)!.stock)?`${quantity(held(line))||'0'} ${found(line)!.unit}`:''}]:[]),
  ...(role==='stock'?[{label:'Batch',show:(line:Row,at:number)=>found(line)?.expiry?<input className="cw-cell cw-batch" maxLength={30} aria-label={`Batch of line ${at+1}`} placeholder={kind==='stockout'?'First to expire':''} value={line.lot} onChange={event=>put(at,{lot:event.target.value.toUpperCase()})}/>:''}]:[]),...(kind==='stockin'?[{label:'Expiry date',show:(line:Row,at:number)=>found(line)?.expiry?<input className="cw-cell" type="date" aria-label={`Expiry date of line ${at+1}`} value={line.expiry} onChange={event=>put(at,{expiry:event.target.value})}/>:''}]:[]),...(priced?[{label:'Gross price',right:true,show:(line:Row,at:number)=>line.sample?'Free':cell('Price',at,'grossPrice')},...(discounts?[{label:'Discount %',right:true,show:(line:Row,at:number)=>line.sample?'':cell('Discount',at,'discount')}]:[]),{label:'Tax %',right:true,show:(line:Row)=>rate(line)||''},{label:'Line amount - tax',right:true,show:(line:Row)=>{const net=sum(line);return net===null?'':money(net)}}]:[])];
 const batchesOf:Column<Row>={label:'Batches',show:lotsOf,title:lotsOf},sampleOf:Column<Row>={label:'Sample',show:line=>line.sample?'Yes':''};
 const kept:Column<Row>[]=[...product,unit,...(row?.lines?.some((line:Row)=>line.sample)?[sampleOf]:[]),show(word.quantity,'quantity',quantity),...(row?.lines?.[0]?.amount?[show('Gross price','grossPrice'),show('Discount %','discount',quantity),show('Net price','netPrice'),{label:'Tax',show:(line:Row)=>line.tax?`${line.tax} ${quantity(line.rate)}%`:''},show('Line amount - tax','amount')]:[]),
  ...(role==='order'?[show(sideName==='sale'?'Delivered qty.':'Received qty.','delivered',quantity)]:[]),...(role==='move'?[show('Return quantity','returned',quantity)]:[]),...(role==='bill'?[show('Credited qty.','credited',quantity)]:[]),...(role==='back'?[{label:'Return reason',show:(line:Row)=>line.reason}]:[]),...(row?.lines?.some((line:Row)=>lotsOf(line))?[batchesOf]:[])];
 const taking:Column<Row>[]=[...product,unit,{label:role==='move'?(sideName==='sale'?'To deliver':'To receive'):role==='back'?'Expected ret. qty.':'Can be credited',right:true,show:line=>quantity(line.left)},{label:word.quantity,right:true,show:(line,at)=><input className="cw-cell" inputMode="decimal" aria-label={`Quantity of line ${at+1}`} value={part(line)} onChange={event=>set({taken:{...now.taken,[line.line]:event.target.value}})}/>},
  ...(role==='back'?[{label:'Return reason',show:(line:Row,at:number)=><input className="cw-cell cw-words" maxLength={200} aria-label={`Reason of line ${at+1}`} value={now.reasons[line.line]||''} onChange={event=>set({reasons:{...now.reasons,[line.line]:event.target.value}})}/>}]:[])];
 if(kind==='receipt'&&source?.lines.some((line:Row)=>line.expiry)){const batch=(line:Row,more:Row)=>set({batches:{...now.batches,[line.line]:{lot:'',expiry:'',...now.batches[line.line],...more}}});taking.push({label:'Batch',show:(line,at)=>line.expiry?<input className="cw-cell cw-batch" maxLength={30} aria-label={`Batch of line ${at+1}`} value={now.batches[line.line]?.lot||''} onChange={event=>batch(line,{lot:event.target.value.toUpperCase()})}/>:''},{label:'Expiry date',show:(line,at)=>line.expiry?<input className="cw-cell" type="date" aria-label={`Expiry date of line ${at+1}`} value={now.batches[line.line]?.expiry||''} onChange={event=>batch(line,{expiry:event.target.value})}/>:''})}
 const table=typing&&edit&&!fixed?<><Table label="Lines" rows={now.lines as Row[]} empty="" columns={entry} onRemove={at=>set({lines:now.lines.filter((_:Row,i:number)=>i!==at)})}/><button type="button" className="sx-pill cw-suggest" onClick={()=>set({lines:[...now.lines,LINE]})}>Add line</button>{priced&&!discounts&&<p className="cw-note cw-gap">A discount is asked for on the invoice, once it is created, and then approved.</p>}</>
  :row?.lines?<Table label="Lines" rows={row.lines as Row[]} empty="" columns={kept}/>:fixed?<Table label="Lines" rows={source!.lines as Row[]} empty="" columns={[...product,unit,show(word.quantity,'quantity',quantity),show('Gross price','grossPrice'),show('Discount %','discount',quantity),show('Line amount - tax','amount')]}/>
  :source?.lines?.length?<Table label="Lines" rows={source.lines as Row[]} empty="" columns={taking}/>:source&&role==='credit'?<p className="cw-note">The credit memo takes everything on this return, at the prices of its invoice.</p>:source&&role==='bill'?<p className="cw-note">The invoice takes everything on this document that was not returned, at the prices of the order.</p>:null;
 const totals=priced&&edit&&!fixed?{net:money(net),tax:money(tax),total:money(net+tax)}:row?.total?{net:amount(row.net),tax:amount(row.tax),total:amount(row.total)}:source?.net?{net:amount(source.net),tax:amount(source.tax),total:amount(source.total)}:source?.total&&fixed?{total:amount(source.total)}:null;
 const pay=role==='pay',manage=!pay&&(!!row||priced),tabs=[...(pay?['General']:[]),...(manage?['Management']:[]),...(table?['Lines']:[]),...(totals?['Valuation']:[])],loading=!list.data||open&&!row||edit&&!choices.data;
 const title=isNew?`${word.title}: new`:open?`${word.title} ${open}`:word.title;
 return <Page crumbs={crumbsOf(word.code)} title={title} error={list.error||got.error||choices.error||error} notice={missing||done||undefined} onClose={()=>go('HOME')} buttons={buttons.map(button=>({...button,off:busy}))} arrows={[to(0),to(at-1),to(at+1),to(rows.length-1)]} tabs={loading||missing||!open&&!isNew?undefined:tabs} rail={rail}
  sidebar={<ToteSidebar initialWidth={284} sections={[word.list,'Last read'].map((title,i)=>{const held=(i?read.map(one=>rows.find(other=>other.number===one)).filter(Boolean) as Row[]:rows).map(one=>[one.number,day(one.date),one.partyName||one.description||'']),pages=Array.from({length:Math.ceil(held.length/50)},(_,n)=>held.slice(n*50,n*50+50));return {title,columns:[word.number,'Date',word.party||'Description'],widths:[170,92,160],rows:pages[0]||[],pages,captured:true}})} onSelect={one=>move({number:one[0]})}/>}>
  <PrintHead site={row?.site}/>
  {list.data&&!open&&!isNew&&<Message>There are no {word.list.toLowerCase()} yet.</Message>}
  {!loading&&!missing&&(row||isNew)&&<>
   <Section title={KINDS[kind].title} home><Fields>
    {!pay&&(isNew&&!source&&typing&&sites.length>1?<Choice label={word.site} required width={200} options={sites.map(one=>[one.code,`${one.name} (${one.code})`])} value={now.site} onChange={site=>set({site})}/>:<Text label={word.site} width={120} help={branch(row||source||typing?site:'')} value={row||source||typing?site:''}/>)}<Text label={word.number} width={200} help={isNew?'Given when it is created':undefined} value={open}/>{!pay&&<>{dateField}{partyField}</>}{sourceField}
    {pay?<><Text label="Status" width={150} value={row?statusOf(row):'Entered'}/>{row&&link('Order no.',side.order,row.order)}</>:<>{referenceField}{priced&&edit&&!fixed&&choices.data?.currencies?.length?<Choice label="Currency" required width={120} options={withHeld([[own,own],...choices.data.currencies.filter((one:Row)=>rateOn(one.code,now.date)).map((one:Row)=>[one.code,one.code])] as [string,string][],now.currency)} value={now.currency} onChange={currency=>set(reprice({currency}))}/>:(priced||totals)&&<Text label="Currency" width={98} value={currency}/>}{currency!==own&&(priced||row?.rate)&&<Text label="Conversion rate" number width={150} help={`${own} for 1 ${currency}, fixed on this document`} value={amount(row&&!draft?row.rate:source?.rate||worth)}/>}</>}
    {role==='stock'&&<Text label="Description" required limit={200} width={320} help={isNew?'Why the stock changes':undefined} value={shown.description||''} onChange={isNew?description=>set({description}):undefined}/>}</Fields>
    {role==='back'&&source&&!source.invoiced&&<Tick label="Update order" help="The order waits for these goods again. Otherwise they are taken off what is invoiced." checked={now.update} onChange={update=>set({update})}/>}
    {role==='back'&&source?.invoiced&&<p className="cw-note">The goods are invoiced, so a credit memo has to follow this return.</p>}</Section>
   {pay&&<Section title="General"><Fields><Text label={word.site} width={120} help={branch(row||source?site:'')} value={row||source?site:''}/>{partyField}<Text label="Control" width={165} help={`${side.party} account`} value={company[side.control]||''}/>{dateField}<Text label="Bank" width={165} help="Bank account" value={company.bankAccount||''}/><Text label="Currency" width={98} value={currency}/>{source&&<Text label={source.refund?'Paid too much':'Left to pay'} number width={180} value={amount(source.left)}/>}
     <Text label="BP amount" required={isNew} number width={180} help={(row?row.refund:source?.refund)?'A refund':undefined} value={row?amount(row.amount):paying} onChange={isNew&&source?amount=>set({amount}):undefined}/>{referenceField}{row?.entry&&<Jump label="Journal entry" value={row.entry} run={can('entries.view')?()=>go('JOURNAL',{number:row.entry}):undefined}/>}</Fields></Section>}
   {(asking||asked)&&<Section title="Discount"><Fields>{asking?<><Text label="Discount %" required number width={120} value={asking.percent} onChange={percent=>setAsking({...asking,percent})}/><Text label="Reason" required limit={200} width={400} value={asking.reason} onChange={reason=>setAsking({...asking,reason})}/></>:<><Text label="Discount %" number width={120} value={quantity(asked.percent)}/><Text label="State" width={150} value={asked.state==='Waiting'?'Waiting for approval':asked.state}/><Text label="Reason" width={320} value={asked.reason}/><Text label="Asked by" width={180} help={day(asked.date)} value={asked.by}/>{asked.decidedBy&&<Text label={asked.state+' by'} width={180} value={asked.decidedBy}/>}{asked.note&&<Text label="Note" width={320} value={asked.note}/>}{asked.state==='Approved'&&<Text label="Taken off" number width={180} value={amount(asked.value)}/>}{asked.state==='Waiting'&&can('discounts.validate')&&<Text label="Note" limit={200} width={320} value={note} onChange={setNote}/>}</>}</Fields>{asking&&<div className="cw-row"><button type="button" className="sx-pill cw-main" disabled={busy||!asking.percent||!asking.reason.trim()} onClick={ask}>Ask for approval</button><button type="button" className="sx-pill" onClick={()=>setAsking(null)}>Cancel</button></div>}</Section>}
   {manage&&<Section title="Management"><Fields>{kind==='order'&&(edit?<Choice label="Category" required width={200} help="Direct invoicing: invoiced and not delivered" options={['Normal','Direct invoicing'].map(one=>[one,one])} value={now.category} onChange={category=>set({category})}/>:<Text label="Category" width={200} value={row!.category}/>)}{kind==='quote'&&<Text label="Validity date" type="date" width={150} value={now.valid} onChange={edit?valid=>set({valid}):undefined}/>}
     {row&&<><Text label="Status" width={200} value={statusOf(row)}/><Text label="Made by" width={180} help={[row.changedBy&&`Changed by ${row.changedBy}`,row.validatedBy&&`Validated by ${row.validatedBy}`,row.closedBy&&`Closed by ${row.closedBy}`,row.postedBy&&`Posted by ${row.postedBy}`].filter(Boolean).join(', ')||undefined} value={row.createdBy}/></>}</Fields>
    {row&&(row.first||row.order||row.move||row.back||row.bill||row.credit||row.entry)&&<Group title="Linked documents"><Fields>{link(side?.first?KINDS[side.first].title:'',side?.first,row.first)}{link(KINDS[side.order].title,side.order,row.order)}{link(KINDS[side.move].title,side.move,row.move)}{link(KINDS[side.back].title,side.back,row.back)}{link(KINDS[side.bill].title,side.bill,row.bill)}{link(KINDS[side.credit].title,side.credit,row.credit)}{row.entry&&<Jump label="Journal entry" value={row.entry} run={can('entries.view')?()=>go('JOURNAL',{number:row.entry}):undefined}/>}</Fields></Group>}</Section>}
   {table&&<Section title="Lines">{table}</Section>}
   {totals&&<Section title="Valuation"><Fields>{totals.net!==undefined&&<><Text label="Excluding tax" number width={180} value={totals.net}/><Text label="Tax" number width={180} value={totals.tax!}/></>}<Text label="Including tax" number width={180} value={totals.total}/>
     {row&&role==='order'&&<><Text label="Returned or closed" number width={180} value={amount(row.reduced)}/><Text label="Paid" number width={180} value={amount(row.paid)}/><Text label="Left to pay" number width={180} value={money(number(row.total)-number(row.reduced)-number(row.paid))}/></>}</Fields></Section>}</>}
 </Page>
}
