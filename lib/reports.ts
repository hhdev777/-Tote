// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// What the figures say: stock, expiry, statements, activity, alerts, margins and the CEO table.
// port/reports.py is the same code in Python: change both together (scripts/check-flow.mjs compares them).
import flow from './kinds.json';
import {alerts,alertsSeen} from './notices';
import {AT_TILL,count,dateOf,divide,flowOf,LISTED,marks,money,own,Refused,type Request,saved,text,today,UNIT,words} from './store';

type Json=Record<string,any>;
export const DIMENSIONS=['region','site','group','category','brand','subBrand','item','customer','area','rep'];
const NEWEST=200,FAST=BigInt(80),ZERO=BigInt(0),HUNDRED=BigInt(100); // Lines shown at once; the share of the units sold that makes a product fast-moving
const no=(message:string):never=>{throw new Refused(message)};
const least=(a:string,b:string)=>a<b?-1:a>b?1:0;
const away=(days:number)=>{const [year,month,day]=today().split('-').map(Number);return new Date(Date.UTC(year,month-1,day+days)).toISOString().slice(0,10)};

/** Every product with the names it is grouped by. */
export function goods(self:Request):Map<string,Json>{
 const [categories,brands]=['categories','brands'].map(table=>new Map(self.all(table).map(row=>[row.code,row])));
 return new Map(self.all('products').map(p=>[p.code,{code:p.code,name:p.name,unit:p.unit,boxUnit:p.boxUnit,boxSize:p.boxSize,active:p.active,group:categories.get(p.category)!.group,category:p.category,
  categoryName:categories.get(p.category)!.name,brand:p.brand,brandName:p.brand?brands.get(p.brand)!.name:'',subBrand:p.subBrand,stock:p.stock,minimums:p.minimums,purchasePrice:p.purchasePrice}]));
}
const label=({stock:_,minimums:__,purchasePrice:___,...p}:Json):Json=>p;
const period=(r:Json):[string,string]=>[dateOf(r.from,'Start date'),dateOf(r.to,'End date')||'9999-12-31'];
const held=(self:Request,sites:string[])=>new Map<string,bigint>(self.big(`SELECT product,site,sum(quantity) AS n FROM stock WHERE site IN (${marks(sites)}) GROUP BY product,site`,...sites).map(row=>[`${row.product}\n${row.site}`,row.n]));

/** What customers ordered and did not get yet, and what suppliers still have to bring, in units. */
function promised(self:Request,sites:string[]):[Map<string,bigint>,Map<string,bigint>]{
 const ordered=new Map<string,bigint>(),coming=new Map<string,bigint>();
 for(const [kind,found] of [['order',ordered],['porder',coming],['delivery',ordered]] as [string,Map<string,bigint>][])for(const row of self.rows(`SELECT payload FROM documents WHERE kind = ? AND (site IN (${marks(sites)})${kind==='porder'?` OR json_extract(payload,'$.from') IN (${marks(sites)})`:''})`,kind,...sites,...(kind==='porder'?sites:[]))){
  const document=JSON.parse(row.payload);if(kind==='delivery'?document.validated:document.closed||document.category==='Direct invoicing')continue;
  // What a branch ordered from the head office comes to the branch, and is ordered at the head office
  for(const line of document.lines)for(const [site,sums] of [[document.site,found],...(document.from?[[document.from,ordered]]:[])] as [string,Map<string,bigint>][])if(sites.includes(site)){const key=`${line.product}\n${site}`;sums.set(key,(sums.get(key)??ZERO)+(saved(line.quantity)-(kind==='delivery'?ZERO:saved(line.delivered)))*BigInt(line.size))}
 }
 return [ordered,coming];
}
function stockList(self:Request,r:Json):Json{
 self.need('stock.view');const sites=self.scope(r),there=held(self,sites),[ordered,coming]=promised(self,sites);
 return {stock:[...goods(self).values()].filter(p=>p.stock).flatMap(p=>sites.map(site=>{const key=`${p.code}\n${site}`,quantity=there.get(key)??ZERO,wanted=ordered.get(key)??ZERO,minimum=saved(p.minimums[site]);return {...label(p),site,quantity:text(quantity),minimum:text(minimum),short:quantity<minimum?text(minimum-quantity):'',ordered:text(wanted),coming:text(coming.get(key)??ZERO),available:text(quantity-wanted)}}))};
}
const batches=(self:Request,sites:string[],until:string)=>self.big(`SELECT product,site,lot,expiry,quantity FROM stock WHERE quantity > 0 AND expiry <> '' AND expiry <= ? AND site IN (${marks(sites)}) ORDER BY expiry,product,site,lot`,until,...sites);
/** Batches that have expired or will within this many days. */
function expiry(self:Request,r:Json):Json{
 self.need('stock.view');const sites=self.scope(r),days=count(r.days||String(self.company!.expiryDays),'Days',0,36500),products=goods(self),now=Date.parse(today());
 return {batches:batches(self,sites,away(days)).map(row=>{
  const p=products.get(row.product)!,line:Json={...label(p),site:row.site,lot:row.lot,expiry:row.expiry,days:Math.round((Date.parse(row.expiry)-now)/864e5),quantity:text(row.quantity)};
  if(self.can('margins.view'))line.value=text(divide(row.quantity*self.cost(p,row.site),UNIT));return line;
 }),days};
}
/** Fast-moving goods make the first 80% of the units sold in the period. Dormant goods are in stock and none were sold. */
function speed(self:Request,r:Json):Json{
 self.need('stock.view');const sites=self.scope(r),[from,to]=period(r),there=new Map<string,bigint>();
 for(const [key,quantity] of held(self,sites)){const product=key.split('\n')[0];there.set(product,(there.get(product)??ZERO)+quantity)}
 const where=`FROM sales WHERE site IN (${marks(sites)})`,sold=new Map<string,bigint>(self.big(`SELECT product,sum(quantity) AS n ${where} AND date BETWEEN ? AND ? GROUP BY product`,...sites,from,to).map(row=>[row.product,row.n]));
 const last=new Map<string,string>(self.rows(`SELECT product,max(date) AS d ${where} AND kind = 'invoice' GROUP BY product`,...sites).map(row=>[row.product,row.d])),of=(p:Json)=>sold.get(p.code)??ZERO;
 const found=[...goods(self).values()].filter(p=>p.stock).sort((a,b)=>of(a)>of(b)?-1:of(a)<of(b)?1:least(a.code,b.code)),total=found.reduce((sum,p)=>sum+(of(p)>ZERO?of(p):ZERO),ZERO);let run=ZERO;
 return {products:found.map(p=>{
  const quantity=of(p),stock=there.get(p.code)??ZERO,state=quantity>ZERO?run*HUNDRED<total*FAST?'Fast':'Slow':stock>ZERO?'Dormant':'Not in stock';if(quantity>ZERO)run+=quantity;
  return {...label(p),sold:text(quantity),quantity:text(stock),last:last.get(p.code)||'',state};
 })};
}
/** A chain, its head first and then its shops, or the one customer who is in none. */
const chainOf=(self:Request,customer:Json):Json[]=>{const head=customer.chain||customer.code,all=self.all('customers');return [...all.filter(one=>one.code===head),...all.filter(one=>one.chain===head)]};
/** What a customer, or with `chain` all shops of its chain, was invoiced and paid, from the posted journals. */
function statement(self:Request,r:Json):Json{
 self.need('statements.view');const party=words(r.party,'Customer',20,true).toUpperCase(),customer=self.record('customers',party),[from,to]=period(r),sites=self.scope(r);if(!customer)return no(`Customer ${party} does not exist`);
 const {supplierAccount,customerAccount}=self.company!,all=r.chain===true?chainOf(self,customer):[customer],codes=all.map(one=>one.code),names=new Map(all.map(one=>[one.code,one.name])),both=supplierAccount!==customerAccount?codes.filter(one=>self.record('suppliers',one)):[];
 const where=`FROM entries WHERE customer IN (${marks(codes)})${both.length?` AND NOT (account = ? AND customer IN (${marks(both)}))`:''} AND site IN (${marks(sites)})`,values=[...codes,...(both.length?[supplierAccount,...both]:[]),...sites];
 const worth=(row:Json)=>saved(row.debit)-saved(row.credit),opening=self.rows(`SELECT debit,credit ${where} AND date < ?`,...values,from).reduce((sum,row)=>sum+worth(row),ZERO);let balance=opening;
 const lines=self.rows(`SELECT date,number,site,description,source,debit,credit,customer,(SELECT kind FROM documents WHERE documents.number = entries.source) AS kind ${where} AND date BETWEEN ? AND ? ORDER BY date,id`,...values,from,to).map(({customer:shop,...row})=>{balance+=worth(row);return {...row,balance:text(balance),...(all.length>1?{party:shop,partyName:names.get(shop)}:{})}});
 const unposted=self.row(`SELECT count(*) AS n FROM documents WHERE customer IN (${marks(codes)}) AND kind IN ('invoice','credit','payment') AND json_extract(payload,'$.posted') = 0 AND date <= ? AND site IN (${marks(sites)})`,...codes,to,...sites)!.n;
 return {customer:Object.fromEntries(['code','name','phone','email','address','taxNumber'].map(key=>[key,all[0][key]])),opening:text(opening),lines,closing:text(balance),unposted};
}
/** What is still to pay on every posted invoice, by how long it is overdue. A payment goes to the invoices of its order, the first due first; what is left of it is an advance. */
function aged(self:Request,r:Json):Json{
 self.need('credit.view');const supplier=r.by==='supplier',at=dateOf(r.date,'Date')||today(),sites=self.scope(r),[table,bill,credit,pay]=supplier?['suppliers','pinvoice','pcredit','ppayment']:['customers','invoice','credit','payment'];
 type Item={number:string;kind:string;party:string;site:string;date:string;due:string;amount:bigint;open:bigint};const orders=new Map<string,{party:string;site:string;date:string;bills:Map<string,Item>;paid:bigint}>(),items:Item[]=[];let unposted=0;
 for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN (?, ?, ?) AND date <= ? AND site IN (${marks(sites)}) ORDER BY kind = ? DESC, id`,bill,credit,pay,at,...sites,bill)){
  const d=JSON.parse(row.payload);if(!d.posted){unposted++;continue}
  if(!orders.has(d.order))orders.set(d.order,{party:d.party,site:d.site,date:d.date,bills:new Map(),paid:ZERO});const order=orders.get(d.order)!,worth=d.kind===pay?own(saved(d.amount),d.rate):own(saved(d.net),d.rate)+own(saved(d.tax),d.rate);
  if(d.kind===bill)order.bills.set(d.number,{number:d.number,kind:bill,party:d.party,site:d.site,date:d.date,due:d.due||d.date,amount:worth,open:worth});
  else if(d.kind===credit&&order.bills.has(d.bill))order.bills.get(d.bill)!.open-=worth;
  else order.paid+=d.refund?-worth:worth;
 }
 for(const [number,order] of orders){
  let left=order.paid;for(const one of order.bills.values())if(one.open<ZERO){left-=one.open;one.open=ZERO}
  for(const one of [...order.bills.values()].sort((a,b)=>least(a.due,b.due)||least(a.number,b.number))){const part=left<=ZERO?ZERO:left<one.open?left:one.open;left-=part;one.open-=part;if(one.open)items.push(one)}
  if(left)items.push({number,kind:supplier?'porder':'order',party:order.party,site:order.site,date:order.date,due:'',amount:-left,open:-left});
 }
 const {supplierAccount,customerAccount}=self.company!;
 for(const row of self.rows(`SELECT number,date,account,customer,debit,credit,site FROM entries WHERE source = '' AND customer <> '' AND date <= ? AND site IN (${marks(sites)}) ORDER BY id`,at,...sites)){
  const both=self.record('customers',row.customer)&&self.record('suppliers',row.customer);if(both?(supplierAccount!==customerAccount&&row.account===supplierAccount)!==supplier:!self.record(table,row.customer))continue;
  const worth=(saved(row.debit)-saved(row.credit))*BigInt(supplier?-1:1);items.push({number:row.number,kind:'entry',party:row.customer,site:row.site,date:row.date,due:row.date,amount:worth,open:worth});
 }
 const parties=new Map<string,Record<string,bigint>>(),nameOf=(code:string)=>self.record(table,code)!.name;
 const shown=items.map(one=>{
  const days=one.due?Math.round((Date.parse(at)-Date.parse(one.due))/864e5):0,part=!one.due?'advance':days<=0?'later':days<=30?'d30':days<=60?'d60':days<=90?'d90':'over';
  if(!parties.has(one.party))parties.set(one.party,{later:ZERO,d30:ZERO,d60:ZERO,d90:ZERO,over:ZERO,advance:ZERO,total:ZERO});const party=parties.get(one.party)!;party[part]+=one.open;party.total+=one.open;
  return {...one,days:Math.max(days,0),partyName:nameOf(one.party),amount:text(one.amount),open:text(one.open)};
 });
 return {items:shown.sort((a,b)=>least(a.due,b.due)||least(a.number,b.number)),unposted,date:at,
  parties:[...parties].sort((a,b)=>least(a[0],b[0])).map(([party,found])=>({party,partyName:nameOf(party),phone:self.record(table,party)!.phone||'',...Object.fromEntries(Object.entries(found).map(([key,value])=>[key,text(value)]))}))};
}
/** What came in from each customer against all that was ordered. A payment is money on their account, so it counts below 0, and the two come to nothing once
 * every order is paid. What is left is the difference, below 0 when the customer still has to pay and above it when more came in than was ordered. */
function cashCustomer(self:Request,r:Json):Json{
 self.need('credit.view');const sites=self.scope(r),at=today(),party=words(r.party,'Customer',20).toUpperCase(),sums=new Map<string,{site:string;party:string;ar:bigint;orders:bigint}>(),lines:Json[]=[];
 const of=(site:string,code:string)=>{const key=`${code}\n${site}`;if(!sums.has(key))sums.set(key,{site,party:code,ar:ZERO,orders:ZERO});return sums.get(key)!},put=(kind:string,d:Json,amount:bigint,pending:bigint,state:string)=>lines.push({kind,number:d.number,date:d.date,site:d.site,party:d.party,order:d.order||'',method:d.method||'',by:d.createdBy||'',amount:text(amount),pending,state});
 for(const one of aged(self,{...r,by:'customer',date:''}).items){if(one.kind!=='entry'||party&&one.party!==party)continue;const open=saved(one.open);of(one.site,one.party).ar+=open;put('entry',one,open,open,'By hand')}
 const orders=new Map<string,{d:Json;worth:bigint;left:bigint}>();
 for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN ('order','payment') AND site IN (${marks(sites)})${party?' AND customer = ?':''} ORDER BY kind = 'order' DESC, id`,...sites,...(party?[party]:[]))){
  const d=JSON.parse(row.payload),sum=of(d.site,d.party);if(d.kind==='order'){const worth=own(saved(d.total)-saved(d.reduced),d.rate);orders.set(d.number,{d,worth,left:worth});sum.orders+=worth;continue}
  const paid=own(saved(d.amount),d.rate)*BigInt(d.refund?-1:1),counts=d.posted&&d.date<=at;orders.get(d.order)!.left-=paid;if(counts)sum.ar-=paid;put('payment',d,-paid,counts?ZERO:paid,counts?'Received':d.posted?'Dated later':'Not posted');
 }
 for(const {d,worth,left} of orders.values())put('order',d,worth,left,left>ZERO?'To be paid':left<ZERO?'To be refunded':'Paid');
 const name=(code:string)=>self.record('customers',code)?.name||'',times=new Map(self.rows(`SELECT number,min(time) AS time,min(id) AS id FROM events WHERE type = 'Created' AND site IN (${marks(sites)}) GROUP BY number`,...sites).map(row=>[row.number as string,{time:Number(row.time),id:Number(row.id)}])); // In the order they were made: two can be made in the same second
 const shown=lines.sort((a,b)=>least(a.date,b.date)||(times.get(a.number)?.id||0)-(times.get(b.number)?.id||0)||least(a.number,b.number)).map(row=>({...row,time:times.get(row.number)?.time||0,partyName:name(row.party)}) as Json);
 return {customers:[...sums.values()].sort((a,b)=>least(a.site,b.site)||least(a.party,b.party)).map(({ar,orders,...row})=>({...row,partyName:name(row.party),ar:text(ar),orders:text(orders),difference:text(-ar-orders)})),
  pending:shown.filter(row=>row.pending).map(row=>({...row,pending:text(row.pending)})),...(r.lines===true?{lines:shown.map(row=>({...row,pending:text(row.pending)}))}:{})};
}
/** Every income, expense and tax account: what its journals say against the posted documents behind them and what was entered by hand, and the
 * tax by its rate against the rate of its day. Income and tax to pay count as credits, so all of them read as amounts above 0. */
function reconcile(self:Request,r:Json):Json{
 self.need('entries.view');const sites=self.scope(r),[from,to]=period(r),company=self.company!,taxes=Object.values(flow.sides).map(side=>company[side.tax]).filter(Boolean),values=[from,to,...sites],rows=new Map<string,Json>(),waiting:Json[]=[],rates=new Map<string,{side:string;tax:string;name:string;rate:string;net:bigint;due:bigint;charged:bigint}>();
 for(const account of self.all('accounts').map(row=>self.typedAccount(row)))if(['Income','Expense'].includes(account.type)||taxes.includes(account.code))rows.set(account.code,{account:account.code,name:account.name,type:taxes.includes(account.code)?'Tax':account.type,way:BigInt(['Expense','Asset'].includes(account.type)?1:-1),active:account.active,ledger:ZERO,hand:ZERO,documents:ZERO,tax:ZERO,waiting:0,queries:0});
 const put=(code:string,key:string,amount:bigint)=>{const row=rows.get(code);if(row)row[key]+=amount*(row.way as bigint)};
 for(const row of self.rows(`SELECT account,debit,credit,source FROM entries WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})`,...values)){const amount=saved(row.debit)-saved(row.credit);put(row.account,'ledger',amount);if(!row.source)put(row.account,'hand',amount)}
 for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN ('invoice','credit','pinvoice','pcredit','expense') AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,...values)){
  const d=JSON.parse(row.payload),side=Object.values(flow.sides).find(one=>[one.bill,one.credit].includes(d.kind)),code=side?company[side.trade]:d.account,net=own(saved(side?d.net:d.amount),d.rate),tax=side?own(saved(d.tax),d.rate):ZERO,sign=BigInt(!side||['credit','pinvoice'].includes(d.kind)?1:-1);
  if(!d.posted){if(side||rows.has(code)){waiting.push({kind:d.kind,number:d.number,date:d.date,site:d.site,party:d.party||'',partyName:self.named(d).partyName||'',account:code,amount:text(net),tax:text(tax)});const held=rows.get(code);if(held)held.waiting++}continue}
  put(code,'documents',net*sign);put(code,'tax',tax*sign);if(!side)continue;put(company[side.tax],'documents',tax*sign);
  const way=BigInt(d.kind==='credit'||d.kind==='pcredit'?-1:1);
  for(const line of d.lines){const amount=saved(line.amount),key=[side.party,line.tax||'',line.rate].join('\n'),found=rates.get(key)||{side:side.party==='Customer'?'Sales':'Purchases',tax:line.tax||'',name:line.tax&&self.record('taxes',line.tax)?.name||'',rate:line.rate,net:ZERO,due:ZERO,charged:ZERO},now=line.tax?saved(self.record('taxes',line.tax)?.rates.filter((one:Json)=>one.from<=d.date).at(-1)?.rate||'0'):ZERO;
   rates.set(key,found);found.net+=own(amount,d.rate)*way;found.due+=own(divide(amount*now,HUNDRED*UNIT),d.rate)*way;found.charged+=own(saved(line.taxAmount),d.rate)*way}
 }
 for(const {payload} of self.rows('SELECT payload FROM queries')){const q=JSON.parse(payload),row=rows.get(q.account);if(row&&q.state!=='Closed'&&sites.includes(q.site))row.queries++}
 const order=['Income','Expense','Tax'];
 return {accounts:[...rows.values()].filter(row=>row.active||row.ledger||row.documents).sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type)||least(a.account,b.account)).map(({way:_,active:__,ledger,hand,documents,tax,...row})=>({...row,ledger:text(ledger as bigint),hand:text(hand as bigint),documents:text(documents as bigint),difference:text((ledger as bigint)-(hand as bigint)-(documents as bigint)),tax:text(tax as bigint)})),
  taxes:[...rates.values()].sort((a,b)=>least(b.side,a.side)||least(a.tax,b.tax)||least(a.rate,b.rate)).map(({net,due,charged,...row})=>({...row,net:text(net),due:text(due),charged:text(charged),difference:text(charged-due)})),waiting};
}
/** Where one customer stands against the authorised credit. */
function credit(self:Request,r:Json):Json{
 self.need('credit.view');const party=words(r.party,'Customer',20,true).toUpperCase(),customer=self.record('customers',party);if(!customer)return no(`Customer ${party} does not exist`);
 const [used,coming]=self.creditOf(party),limit=saved(customer.limit);return {credit:customer.credit??'Free',limit:text(limit),used:text(used),coming:text(coming),left:text(limit-used)};
}
/** How many invoices each branch issued on each day, and their value without tax. */
function daily(self:Request,r:Json):Json{
 self.need('invoices.view');const sites=self.scope(r),values=[...period(r),...sites],where=`kind = 'invoice' AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) GROUP BY date,site`;
 const net=new Map<string,bigint>(self.big(`SELECT date,site,sum(net) AS n FROM sales WHERE ${where}`,...values).map(row=>[row.date+row.site,row.n]));
 return {days:self.rows(`SELECT date,site,count(*) AS n FROM documents WHERE ${where} ORDER BY date DESC,site`,...values).map(row=>({date:row.date,site:row.site,count:row.n,net:text(net.get(row.date+row.site)??ZERO)}))};
}
const told=(self:Request,row:Json):Json=>({...row,partyName:(self.record('customers',row.party)||self.record('suppliers',row.party))?.name||''});
/** Everything that was made, changed, validated, posted, approved or deleted. */
function activity(self:Request,r:Json):Json{
 self.need('activity.view');const sites=self.scope(r),where=`FROM events WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})`,values=[...period(r),...sites];
 return {total:self.row(`SELECT count(*) AS n ${where}`,...values)!.n,events:self.rows(`SELECT * ${where} ORDER BY id DESC LIMIT ?`,...values,LISTED).map(row=>told(self,row))};
}
/** What needs doing now: goods that expire, stock that is too low, and discounts to approve. */
export function pending(self:Request,sites:string[]):Json{
 const now={expired:0,expiring:0,short:0,discounts:0,branches:0};
 if(self.can('stock.view')){
  for(const row of batches(self,sites,away(self.company!.expiryDays)))now[row.expiry<today()?'expired':'expiring']++;
  const there=held(self,sites);for(const p of self.all('products'))if(p.active)for(const [site,wanted] of Object.entries(p.minimums) as [string,string][])if(sites.includes(site)&&(there.get(`${p.code}\n${site}`)??ZERO)<saved(wanted))now.short++;
 }
 if(self.can('discounts.validate'))now.discounts=self.row(`SELECT count(*) AS n FROM documents WHERE kind IN ('order','invoice') AND json_extract(payload,'$.askedDiscount.state') = 'Waiting' AND site IN (${marks(sites)})`,...sites)!.n;
 if(self.can('transfers.create'))now.branches=self.row(`SELECT count(*) AS n FROM documents WHERE kind = 'porder' AND json_extract(payload,'$.from') IN (${marks(sites)}) AND ${WAITING[0][2]}`,...sites)!.n;
 return now;
}
function discounts(self:Request,r:Json):Json{
 self.need('discounts.view');const sites=self.scope(r);
 return {documents:self.rows(`SELECT payload FROM documents WHERE kind IN ('order','invoice') AND json_extract(payload,'$.askedDiscount.state') IS NOT NULL AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id DESC LIMIT ?`,...period(r),...sites,LISTED).map(row=>JSON.parse(row.payload)).filter(row=>row.kind!=='order'||self.seen(row)).map(row=>self.named(row))};
}
/** Sales by branch, product and month, for the CEO table. The page does the picking and adding up. */
function salesTable(self:Request,r:Json):Json{
 self.need('ceo.view');const sites=self.scope(r),range=period(r),products=goods(self),customers=chosen(r).customer||[],more=customers.length?` AND customer IN (${marks(customers)})`:'';
 const rows=self.big(`SELECT site,product,substr(date,1,7) AS month,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})${more} GROUP BY site,product,month ORDER BY site,product,month`,...range,...sites,...customers),used=new Set(rows.map(row=>row.product));
 return {products:[...products.values()].filter(p=>used.has(p.code)).map(label),rows:rows.map(row=>[row.site,row.product,row.month,text(row.net),text(row.quantity)])};
}
/** The values picked for each dimension. */
function chosen(r:Json):Record<string,string[]>{
 const given=r.filters||{},found:Record<string,string[]>={};if(typeof given!=='object'||Array.isArray(given))return no('Unknown filter');
 for(const [key,values] of Object.entries(given)){if(!DIMENSIONS.includes(key)||!Array.isArray(values)||values.length>2000||values.some(value=>typeof value!=='string'))return no('Unknown filter');if(values.length)found[key]=values}
 return found;
}
type Sum={key:string;name:string;now:bigint[];before:bigint[];customers:Set<string>};
/** Sales, and margins for those who may see them, by any dimension or over time, next to the same days a year before. */
function salesDetail(self:Request,r:Json):Json{
 if(!self.can('ceo.view'))self.need('margins.view');
 const by=r.by,margins=self.can('margins.view'),sites=self.scope(r),[from,to]=period(r),timed=by==='month'||by==='day';if(![...DIMENSIONS,'month','day','lines'].includes(by))no('Unknown column');
 const picked=Object.entries(chosen(r)),products=goods(self),places=new Map(self.all('sites').map(site=>[site.code,site])),people=new Map(self.all('customers').map(one=>[one.code,one]));
 const valuesOf=(row:Json):Json=>{const p=products.get(row.product)!,site=places.get(row.site)!;return {region:site.region,site:site.code,group:p.group,category:p.category,brand:p.brand,subBrand:p.subBrand,item:p.code,customer:row.customer,area:people.get(row.customer)?.area||'',rep:people.get(row.customer)?.rep||''}};
 const nameOf=(key:string,row:Json):string=>{const p=products.get(row.product)!;return by==='customer'?self.record('customers',key)?.name||key:by==='site'?places.get(row.site)!.name:by==='category'?p.categoryName:by==='brand'?p.brandName:by==='item'?p.name:key};
 const allowed=(row:Json)=>{const values=valuesOf(row);return picked.every(([key,wanted])=>wanted.includes(values[key]))};
 const where=`FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})`,empty=(key:string,name:string):Sum=>({key,name,now:[ZERO,ZERO,ZERO,ZERO],before:[ZERO,ZERO,ZERO,ZERO],customers:new Set()}),total=empty('','Total'),found=new Map<string,Sum>();
 const collect=(first:string,last:string,when:'now'|'before')=>{
  const part=by==='month'?'substr(date,1,7)':by==='day'?'date':"''";
  for(const row of self.big(`SELECT site,product,customer,${part} AS part,sum(net) AS net,sum(quantity) AS quantity,sum(cost) AS cost,sum(CASE WHEN cost = 0 AND quantity <> 0 THEN net ELSE 0 END) AS bare ${where} GROUP BY site,product,customer,part ORDER BY site,product,customer,part`,first,last,...sites)){
   if(!allowed(row))continue;let key:string=by==='lines'?'':timed?row.part:valuesOf(row)[by];
   if(when==='before'&&timed)key=`${String(Number(key.slice(0,4))+1)}${key.slice(4)==='-02-29'?'-02-28':key.slice(4)}`; // A month or day stands next to the same one a year before
   if(!found.has(key))found.set(key,empty(key,timed||by==='lines'?key:nameOf(key,row)));
   for(const line of [found.get(key)!,total]){[row.net,row.quantity,row.cost,row.bare].forEach((value,at)=>line[when][at]+=value);if(when==='now'&&row.net>ZERO)line.customers.add(row.customer)}
  }
 };
 collect(from,to,'now');const before=from&&r.to?[yearBefore(from),yearBefore(to)]:['',''];if(before[0])collect(before[0],before[1],'before');
 const shown=(line:Sum):Json=>({key:line.key,name:line.name,net:text(line.now[0]),quantity:text(line.now[1]),beforeNet:text(line.before[0]),beforeQuantity:text(line.before[1]),customers:line.customers.size,...(margins?{cost:text(line.now[2]),margin:text(line.now[0]-line.now[2]),bare:text(line.now[3])}:{})});
 const answer={total:shown(total),beforeFrom:before[0],beforeTo:before[1]};
 if(by!=='lines')return {...answer,rows:[...found.values()].sort((a,b)=>timed?least(a.key,b.key):a.now[0]>b.now[0]?-1:a.now[0]<b.now[0]?1:least(a.key,b.key)).map(shown)};
 const lines:Json[]=[];let n=0;
 for(const row of self.big(`SELECT number,line,kind,date,site,product,customer,quantity,net,cost ${where} ORDER BY date DESC,number DESC,line`,from,to,...sites))if(allowed(row)&&++n<=NEWEST)
  lines.push({number:row.number,line:Number(row.line),kind:row.kind,date:row.date,site:row.site,product:row.product,name:products.get(row.product)!.name,customer:row.customer,customerName:self.record('customers',row.customer)?.name||'',quantity:text(row.quantity),net:text(row.net),...(margins?{cost:text(row.cost)}:{})});
 return {...answer,lines,count:n};
}
/** What each cashier took and paid out in a period, by the way it was paid, and their cash registers. Without the right to close the registers of others, only one's own. */
function cashiers(self:Request,r:Json):Json{
 self.need('registers.view');const sites=self.scope(r),range=period(r),all=self.can('registers.modify'),me=self.user!.username,found=new Map<string,Json>(),people=new Map(self.rows('SELECT username,name FROM users').map(row=>[row.username,row.name]));
 const keys:Record<string,string>={Cash:'cash','Bank transfer':'bank',Card:'card',POS1:'card',POS2:'card',POS3:'card',Cheque:'cheque'},sums=new Map<string,Record<string,bigint>>();
 for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,...range,...sites)){
  const d=JSON.parse(row.payload);if(!all&&d.createdBy!==me)continue;const key=`${d.createdBy}\n${d.site}`,flow=flowOf(d);
  if(!found.has(key)){found.set(key,{user:d.createdBy,name:people.get(d.createdBy)||d.createdBy,site:d.site,count:0});sums.set(key,{cash:ZERO,bank:ZERO,card:ZERO,cheque:ZERO,total:ZERO,out:ZERO,cashOut:ZERO,left:ZERO})}
  const line=sums.get(key)!,cash=d.method==='Cash';
  if(flow>ZERO){found.get(key)!.count++;line[keys[d.method||'Bank transfer']]+=flow;line.total+=flow}else{line.out-=flow;if(cash)line.cashOut-=flow}
  if(cash)line.left+=flow;
 }
 const registers=self.rows(`SELECT payload FROM documents WHERE kind = 'register' AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id DESC LIMIT ?`,...range,...sites,LISTED).map(row=>JSON.parse(row.payload)).filter(d=>all||d.createdBy===me).map(d=>({...d,name:people.get(d.createdBy)||d.createdBy}));
 // Every order of the period with what was paid on it, by the way it was paid, in the company's currency. One's own are those one made or took a payment on.
 const ways:Record<string,string>={Cash:'cash','Bank transfer':'bank',Cheque:'cheque',Card:'pos',POS1:'pos1',POS2:'pos2',POS3:'pos3'},paid=new Map<string,Json[]>(),totals:Record<string,bigint>=Object.fromEntries(['order',...Object.values(ways),'paid'].map(name=>[name,ZERO]));
 for(const row of self.rows("SELECT payload FROM documents WHERE kind = 'payment' AND json_extract(payload,'$.order') IN (SELECT number FROM documents WHERE kind = 'order' AND date BETWEEN ? AND ?) ORDER BY id",...range)){const d=JSON.parse(row.payload);paid.set(d.order,[...(paid.get(d.order)||[]),d])}
 const orders=self.rows(`SELECT payload FROM documents WHERE kind = 'order' AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,...range,...sites).map(row=>JSON.parse(row.payload) as Json).filter(d=>all||d.createdBy===me||paid.get(d.number)?.some(one=>one.createdBy===me)).map(d=>{
  const sum:Record<string,bigint>=Object.fromEntries(Object.keys(totals).map(name=>[name,ZERO]));sum.order=own(saved(d.total),d.rate);for(const one of paid.get(d.number)||[]){const flow=flowOf(one);sum[ways[one.method||'Bank transfer']]+=flow;sum.paid+=flow}
  for(const name of Object.keys(totals))totals[name]+=sum[name];return {number:d.number,site:d.site,phone:self.record('customers',d.party)?.phone||'',date:d.date,user:d.createdBy,...Object.fromEntries(Object.entries(sum).map(([name,value])=>[name,text(value)]))};
 });
 return {orders,totals:Object.fromEntries(Object.entries(totals).map(([name,value])=>[name,text(value)])),cashiers:[...found].sort((a,b)=>least(a[0],b[0])).map(([key,line])=>({...line,...Object.fromEntries(Object.entries(sums.get(key)!).map(([name,value])=>[name,text(value)]))})),registers};
}
/** The balance of one account in the posted journals, with those under it. */
const balanceOf=(self:Request,account:string,sites:string[],family=self.family(account))=>self.rows(`SELECT debit,credit FROM entries WHERE account IN (${marks(family)}) AND site IN (${marks(sites)})`,...family,...sites).reduce((sum,row)=>sum+saved(row.debit)-saved(row.credit),ZERO);
const best=(self:Request,by:'product'|'customer'|'site',table:string,most:number,from:string,to:string,sites:string[],party='')=>self.big(`SELECT ${by} AS code,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND (? = '' OR customer = ?) AND site IN (${marks(sites)}) GROUP BY ${by} ORDER BY sum(net) DESC,${by} LIMIT ?`,from,to,party,party,...sites,most).map(row=>({code:row.code,name:self.record(table,row.code)?.name||'',net:text(row.net),quantity:text(row.quantity)}));
const WAITING=[['deliveries.create','order',"json_extract(payload,'$.category') <> 'Direct invoicing' AND json_extract(payload,'$.closed') = 0 AND EXISTS (SELECT 1 FROM json_each(payload,'$.lines') WHERE CAST(json_extract(value,'$.delivered') AS REAL) < CAST(json_extract(value,'$.quantity') AS REAL))"],
  ['deliveries.validate','delivery',"json_extract(payload,'$.validated') = 0"],['invoices.create','delivery',"json_extract(payload,'$.validated') = 1 AND json_extract(payload,'$.bill') = '' AND EXISTS (SELECT 1 FROM json_each(payload,'$.lines') WHERE CAST(json_extract(value,'$.deducted') AS REAL) < CAST(json_extract(value,'$.quantity') AS REAL))"],
  ['invoices.post','invoice',"json_extract(payload,'$.posted') = 0"],['payments.post','payment',"json_extract(payload,'$.posted') = 0"],['expenses.post','expense',"json_extract(payload,'$.posted') = 0"],['registers.modify','register',"json_extract(payload,'$.state') = 'Open'"]];
const LATE="json_extract(payload,'$.posted') = 0",TO_BILL=WAITING[2][2],UNDONE=WAITING[0][2];
/** The lists beside the home page: what waits for its next step, by the same rules as the dashboards. */
const WAITS:Record<string,[kind:string,permission:string,test:string,/** Where the branch stands that has to act. */site?:string]>={orders:['order','orders.view',UNDONE],validate:['delivery','deliveries.view',WAITING[1][2]],billing:['delivery','deliveries.view',TO_BILL],posting:['invoice','invoices.view',LATE],discounts:['order invoice','discounts.view',"json_extract(payload,'$.askedDiscount.state') = 'Waiting'"],returns:['return','returns.view',"json_extract(payload,'$.credit') = '' AND json_extract(payload,'$.deducted') = 0"],payments:['payment','payments.view',LATE],
 requests:['request','requests.view',"json_extract(payload,'$.order') = '' AND coalesce(json_extract(payload,'$.closed'),0) = 0"],arriving:['porder','porders.view',UNDONE],bills:['receipt','receipts.view',TO_BILL],transfers:['porder','transfers.create',UNDONE,"json_extract(payload,'$.from')"]};
/** How many wait in each list, and the documents of one of them, the oldest first. */
function waiting(self:Request,r:Json):Json{
 const sites=self.scope(r),list=r.list===undefined||r.list===''?'':String(r.list);if(list&&!Object.hasOwn(WAITS,list))no('Unknown list');if(list)self.need(WAITS[list][1]);
 const counts=Object.fromEntries(Object.entries(WAITS).filter(([,[,permission]])=>self.can(permission)).map(([key,[kind,,test,site='site']])=>[key,self.row(`SELECT count(*) AS n FROM documents WHERE kind IN (${marks(kind.split(' '))}) AND ${test} AND ${site} IN (${marks(sites)})`,...kind.split(' '),...sites)!.n]));if(self.can('credit.view'))counts.cash=(cashCustomer(self,{sites:r.sites}).customers as Json[]).filter(row=>saved(row.difference)).length; // The customers whose payments and orders differ
 return {counts,documents:list?self.rows(`SELECT payload FROM documents WHERE kind IN (${marks(WAITS[list][0].split(' '))}) AND ${WAITS[list][2]} AND ${WAITS[list][3]||'site'} IN (${marks(sites)}) ORDER BY date,id LIMIT ?`,...WAITS[list][0].split(' '),...sites,LISTED).map(row=>self.named(JSON.parse(row.payload))):[]};
}
/** The balance of every account by currency: before the dates, in them and after them, in the company's currency and in one to compare with. */
function byCurrency(self:Request,r:Json):Json{
 self.need('entries.view');const sites=self.scope(r),from=dateOf(r.from,'Start date'),to=dateOf(r.to,'End date')||'9999-12-31';if(from>to)no('The end date is before the start date');
 const control=words(r.control,'Control',20).toUpperCase(),filter=words(r.filter,'Filter',20).toUpperCase(),exchange=words(r.exchange,'Exchange currency',3).toUpperCase(),divisor=BigInt(count(r.divisor||'0','Divisor',0,999999999))||BigInt(1);
 const own=self.company!.currency,rate=exchange?saved(exchange===own?text(UNIT):self.rateFor(exchange,to>today()?today():to)):ZERO,parts=filter.split('*'),fits=(code:string)=>{if(!filter)return true;let at=0;for(const [index,part] of parts.entries()){const found=index?code.indexOf(part,at):code.startsWith(part)?0:-1;if(found<0)return false;at=found+part.length}return parts.length===1||parts.at(-1)===''||code.endsWith(parts.at(-1)!)};
 type Sums={opening:bigint;debit:bigint;credit:bigint};const ledger=self.ledger(r.ledger),none=():Sums=>({opening:ZERO,debit:ZERO,credit:ZERO}),sums=new Map<string,Sums&{account:string;currency:string;ledger:Sums}>(),controls=new Set<string>(),mains=self.mains();
 for(const row of self.rows(`SELECT number,date,account,customer AS party,debit,credit,currency FROM entries WHERE date <= ? AND site IN (${marks(sites)}) ORDER BY account,currency,id`,to,...sites)){
  if(row.party)controls.add(row.account);const main=mains.get(row.account);
  for(const account of main?[row.account,main]:[row.account]){if(control&&account!==control||!fits(account))continue;
  const key=`${account}\n${row.currency}`,line=sums.get(key)||{account,currency:row.currency,...none(),ledger:none()};sums.set(key,line);const plus=saved(row.debit),minus=saved(row.credit);
  for(const [to,debit,credit] of [[line,plus,minus],[line.ledger,ledger.turn(plus,row.date,row.number),ledger.turn(minus,row.date,row.number)]] as [Sums,bigint,bigint][])if(row.date<from)to.opening+=debit-credit;else{to.debit+=debit;to.credit+=credit}}
 }
 const figures=(line:Sums,turn:(value:bigint)=>bigint)=>({opening:text(turn(line.opening)),debit:text(turn(line.debit)),credit:text(turn(line.credit))}),named=(code:string)=>self.record('accounts',code)?.name||'';
 return {currency:own,ledger:ledger.code,exchange,limited:self.mine().length<self.all('sites').length,controls:[...controls].map(code=>({code,name:named(code)})),
  balances:[...sums.values()].sort((a,b)=>least(a.account,b.account)||least(a.currency,b.currency)).map(line=>({account:line.account,name:named(line.account),...(sums.has(`${mains.get(line.account)}\n${line.currency}`)?{under:mains.get(line.account)}:{}),currency:line.currency,...figures(line,value=>divide(value,divisor)),ledger:figures(line.ledger,value=>divide(value,divisor)),...(exchange?{converted:figures(line,value=>divide(value*UNIT,rate*divisor))}:{})}))};
}
/** The journal an entry is in, by the document that made it. What was entered by hand is in the general one. */
const JOURNALS=['SAL','PUR','BNK','GEN'],journalOf=(kind:string)=>{const one=flow.kinds[kind as keyof typeof flow.kinds];return !one?'GEN':['pay','spend'].includes(one.role)?'BNK':one.side==='sale'?'SAL':one.side==='purchase'?'PUR':'GEN'};
/** What the entries can be narrowed to, beside the criteria: a field of the journal or of its lines, compared with a value. */
const RULES:Record<string,string>={number:'text',date:'date',site:'text',journal:'text',type:'text',source:'text',reference:'text',description:'text',currency:'text',account:'text',party:'text',amount:'amount',line:'count'},SAME=['Equal','Greater than','Less than','Different'],LONGEST=1000;
function rulesOf(given:unknown):((row:Json)=>boolean)[]{
 if(given===undefined||given===null)return [];if(!Array.isArray(given)||given.length>20)no('There can be 20 conditions at most');
 return (given as unknown[]).map(one=>{
  const {field,operator,value}=(one&&typeof one==='object'&&!Array.isArray(one)?one:{}) as Json;if(typeof field!=='string'||!Object.hasOwn(RULES,field))no('Choose a field for each condition');if(!SAME.includes(operator))no('Choose an operator for each condition');
  const kind=RULES[field],typed=words(value,'Value',60),wanted=kind==='date'?dateOf(typed,'Value',true):kind==='amount'?money(typed,'Value'):kind==='count'?count(typed,'Value',0,999999999):typed.toUpperCase();
  return (row:Json)=>{const held=kind==='text'?String(row[field]).toUpperCase():row[field];return operator==='Equal'?held===wanted:operator==='Different'?held!==wanted:operator==='Greater than'?held>wanted:held<wanted};
 });
}
/** Everyone this person may choose from: the customers and the suppliers they may see, and who has entries in their branches. */
function parties(self:Request):Json{
 const may={customers:self.can('customers.view'),suppliers:self.can('suppliers.view'),entries:self.can('entries.view')||self.can('credit.view')};if(!may.customers&&!may.suppliers&&!may.entries)self.need('customers.view');const sites=self.scope({}),found=new Map<string,string>();
 if(may.entries)for(const row of self.rows(`SELECT DISTINCT customer AS code FROM entries WHERE customer <> '' AND site IN (${marks(sites)}) ORDER BY customer`,...sites))found.set(row.code,(self.record('customers',row.code)||self.record('suppliers',row.code))?.name||'');
 for(const table of ['customers','suppliers'] as const)if(may[table])for(const row of self.all(table))if(!found.has(row.code))found.set(row.code,row.name);
 return {parties:[...found].map(([code,name])=>({code,name})).sort((a,b)=>a.code<b.code?-1:a.code>b.code?1:0)};
}
/** The entries of an account, the oldest first, with the balance after each, and its balances by month, in the same dates. */
function accountLines(self:Request,r:Json):Json{
 self.need('entries.view');const sites=self.scope(r),[from,to]=period(r);if(from>to)no('The end date is before the start date');
 const account=words(r.account,'Account',20).toUpperCase(),control=words(r.control,'Control',20).toUpperCase(),party=words(r.party,'Customer or supplier',20).toUpperCase(),currency=words(r.currency,'Selection currency',3).toUpperCase(),source=words(r.source,'Source document',40).toUpperCase(),reference=words(r.reference,'Reference',60).toUpperCase();
 const journal=words(r.journal,'Journal',3),type=words(r.type,'Type',20);if(journal&&!JOURNALS.includes(journal))no('This journal does not exist');if(type&&type!=='entry'&&!Object.hasOwn(flow.kinds,type))no('This type does not exist');
 const own_=self.company!.currency,rate=currency&&currency!==own_?saved(self.rateFor(currency,to>today()?today():to)):UNIT,turn=(value:bigint)=>text(divide(value*UNIT,rate)),asked=count(r.page||'1','Page',1,999999999);
 const named=(code:string)=>({code,name:self.record('accounts',code)?.name||''}),mains=self.mains(),family=new Set(self.family(account));
 if(r.choices===true){const all=self.rows(`SELECT account,max(customer) AS party FROM entries WHERE site IN (${marks(sites)}) GROUP BY account ORDER BY account`,...sites);return {accounts:[...new Set(all.flatMap(row=>mains.has(row.account)?[row.account,mains.get(row.account)!]:[row.account]))].sort(least).map(named),controls:all.filter(row=>row.party).map(row=>named(row.account))}} // To choose from, before anything is asked for
 // What is shown is in the currency of the ledger, each entry at the rate of its day; the selection currency goes from the company's own amounts
 const ledger=self.ledger(r.ledger),rules=rulesOf(r.rules),byAmount=rules.length>0&&(r.rules as Json[]).some(rule=>rule.field==='amount'),at=(date:string)=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
 type Month={debit:bigint;credit:bigint;plus:bigint;minus:bigint};let opening=ZERO,debit=ZERO,credit=ZERO,ownOpening=ZERO,ownDebit=ZERO,ownCredit=ZERO,earliest='',latest='';const lines:Json[]=[],accounts=new Set<string>(),controls=new Set<string>(),months=new Map<number,Month>(),empty=():Month=>({debit:ZERO,credit:ZERO,plus:ZERO,minus:ZERO}),debits=new Set<number>();
 for(const row of self.rows(`SELECT entries.id,entries.number,line,entries.date,account,entries.customer AS party,debit,credit,currency,description,source,entries.site,documents.kind,json_extract(documents.payload,'$.reference') AS reference FROM entries LEFT JOIN documents ON documents.number = entries.source WHERE entries.site IN (${marks(sites)}) ORDER BY entries.date,entries.id`,...sites)){
  accounts.add(row.account);if(mains.has(row.account))accounts.add(mains.get(row.account)!);if(row.party)controls.add(row.account);const kind=row.kind||'',ref=kind&&self.can(`${flow.kinds[kind as keyof typeof flow.kinds].key}.view`)?row.reference||'':'';
  if(account&&!family.has(row.account)||control&&(row.account!==control||!row.party)||party&&row.party!==party||source&&row.source!==source||reference&&!ref.toUpperCase().includes(reference)||journal&&journalOf(kind)!==journal||type&&(kind||'entry')!==type)continue;
  const ownPlus=saved(row.debit),ownMinus=saved(row.credit),turned=(value:bigint)=>ledger.turn(value,row.date,row.number);if(rules.length){const held={...row,source:row.source||'',reference:ref,journal:journalOf(kind),type:kind||'entry',amount:byAmount?turned(ownPlus||ownMinus):ZERO};if(!rules.every(rule=>rule(held)))continue}
  earliest||=row.date;latest=row.date;if(row.date>to)continue;const plus=turned(ownPlus),minus=turned(ownMinus);if(row.date<from){opening+=plus-minus;ownOpening+=ownPlus-ownMinus;continue}
  const key=at(row.date),month=months.get(key)||empty();month.debit+=plus;month.credit+=minus;month.plus+=ownPlus;month.minus+=ownMinus;months.set(key,month);
  debit+=plus;credit+=minus;ownDebit+=ownPlus;ownCredit+=ownMinus;if(ownPlus!==ZERO)debits.add(Number(row.id));const balance=opening+debit-credit;
  lines.push({id:row.id,number:row.number,line:row.line,date:row.date,account:row.account,party:row.party,debit:text(plus),credit:text(minus),currency:row.currency,description:row.description,source:row.source,site:row.site,kind,reference:ref,journal:journalOf(kind),balance:text(balance)});
 }
 const pages=Math.max(1,Math.ceil(lines.length/LONGEST)),page=Math.min(asked,pages),shown=lines.slice((page-1)*LONGEST,page*LONGEST),numbers=[...new Set(shown.map(line=>line.number))],sides=new Map<string,Json[]>();
 // The accounts on the other side of the same journal
 for(const row of self.rows(`SELECT number,account,debit FROM entries WHERE number IN (${marks(numbers)}) ORDER BY id`,...numbers)){const all=sides.get(row.number)||[];all.push(row);sides.set(row.number,all)}
 const matches=self.matches();for(const line of shown)Object.assign(line,{match:'',matched:''},matches.get(Number(line.id)));
 for(const line of shown)line.offset=[...new Set((sides.get(line.number)||[]).filter(row=>!row.debit===debits.has(Number(line.id))).map(row=>row.account))];
 // The months of the dates asked for and nothing outside them, also without movement, from the first entry on
 const now=today(),asked_=r.to?to:now,top=latest>now?latest:now,first_=from>earliest?from:earliest||asked_,low=r.to&&first_>to?to:first_,high=r.to?to:top>low?top:low,start=at(low),end=Math.min(at(high),Math.max(at(low),at(top))),periods:Json[]=[];
 let held=opening,ownHeld=ownOpening;
 for(let key=start;key<=end;key++){const month=months.get(key)||empty();held+=month.debit-month.credit;ownHeld+=month.plus-month.minus;const last=new Date(Date.UTC(Math.floor(key/12),key%12+1,0)).toISOString().slice(0,10);periods.push({date:last>to?to:last,ledger:{balance:text(held),debit:text(month.debit),credit:text(month.credit)},selected:{balance:turn(ownHeld),debit:turn(month.plus),credit:turn(month.minus)}})}
 return {currency:ledger.code,selection:currency||own_,limited:self.mine().length<self.all('sites').length,accounts:[...accounts].sort(least).map(named),controls:[...controls].sort(least).map(named),partyName:party?(self.record('customers',party)||self.record('suppliers',party))?.name||'':'',
  total:lines.length,page,pages,first:(page-1)*LONGEST,lines:shown,opening:text(opening),closing:text(opening+debit-credit),ledger:{debit:text(debit),credit:text(credit),balance:text(debit-credit)},selected:{debit:turn(ownDebit),credit:turn(ownCredit),balance:turn(ownDebit-ownCredit)},
  periods};
}
/** The figures of the home page, each only for those who may see what it comes from. */
function home(self:Request,r:Json):Json{
 const sites=self.scope(r),now=today(),month=now.slice(0,8)+'01',end=new Date(Date.parse(month)-864e5).toISOString().slice(0,10),same=end.slice(0,8)+(now.slice(8)<end.slice(8)?now.slice(8):end.slice(8)),found:Json={date:now,now:pending(self,sites),days:self.company!.expiryDays,todo:[]};
 const net=(from:string,to:string)=>text(self.big(`SELECT coalesce(sum(net), 0) AS n FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})`,from,to,...sites)[0].n);
 if(self.can('invoices.view'))found.sales={today:net(now,now),month:net(month,now),before:net(end.slice(0,8)+'01',same),count:self.row(`SELECT count(*) AS n FROM documents WHERE kind = 'invoice' AND date = ? AND site IN (${marks(sites)})`,now,...sites)!.n,
  days:self.big(`SELECT date,sum(net) AS net FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)}) GROUP BY date ORDER BY date`,away(-29),now,...sites).map(row=>({date:row.date,net:text(row.net)})),
  products:best(self,'product','products',5,month,now,sites),customers:best(self,'customer','customers',5,month,now,sites)};
 if(self.can('credit.view'))for(const [name,by] of [['receivable','customer'],['payable','supplier']]){
  let total=ZERO,overdue=ZERO;for(const row of aged(self,{...r,by,date:''}).parties){total+=saved(row.total);overdue+=saved(row.d30)+saved(row.d60)+saved(row.d90)+saved(row.over)}found[name]={total:text(total),overdue:text(overdue)};
 }
 if(self.can('entries.view'))found.money={bank:text(balanceOf(self,self.company!.bankAccount,sites)),pos:self.company!.posAccount?text(balanceOf(self,self.company!.posAccount,sites)):'',cash:self.company!.cashAccount?text(balanceOf(self,self.company!.cashAccount,sites)):''};
 for(const [permission,kind,test] of WAITING)
  if(self.can(permission)){const n=self.row(`SELECT count(*) AS n FROM documents WHERE kind = ? AND ${test} AND site IN (${marks(sites)})`,kind,...sites)!.n;if(n)found.todo.push({does:permission,count:n})}
 if(self.can('currencies.view')||self.can('orders.create')||self.can('quotes.create'))found.rates=true;
 return found;
}
/** What each shop of a chain owes and bought, and all of them together. */
function chainFigures(self:Request,all:Json[],sites:string[],now:string,aged_?:Json[]):Json{
 const year=now.slice(0,4)+'-01-01',owing=new Map((aged_||[]).map(row=>[row.party,row])),codes=all.map(one=>one.code),total:Record<string,bigint>={};
 const net=(from:string,to:string)=>new Map<string,bigint>(self.big(`SELECT customer,sum(net) AS n FROM sales WHERE customer IN (${marks(codes)}) AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) GROUP BY customer`,...codes,from,to,...sites).map(row=>[row.customer,row.n])),sold=self.can('invoices.view')?[net(year,now),net(yearBefore(year),yearBefore(now))]:null;
 const shops=all.map(one=>{
  const row=owing.get(one.code),own_:Record<string,bigint>={...(aged_?{owed:saved(row?.total||'0'),overdue:['d30','d60','d90','over'].reduce((sum,key)=>sum+saved(row?.[key]||'0'),ZERO)}:{}),...(sold?{year:sold[0].get(one.code)??ZERO,before:sold[1].get(one.code)??ZERO}:{})};
  for(const [key,value] of Object.entries(own_))total[key]=(total[key]??ZERO)+value;return {code:one.code,name:one.name,area:one.area||'',...Object.fromEntries(Object.entries(own_).map(([key,value])=>[key,text(value)]))};
 });
 return {code:all[0].code,name:all[0].name,shops,total:Object.fromEntries(Object.entries(total).map(([key,value])=>[key,text(value)]))};
}
/** One customer on one page: what is owed, the credit, what they buy, and the last documents of each kind. */
function hub(self:Request,r:Json):Json{
 self.need('customers.view');const party=words(r.party,'Customer',20,true).toUpperCase(),customer=self.record('customers',party),sites=self.scope(r),now=today();if(!customer)return no(`Customer ${party} does not exist`);
 const found:Json={customer:{...customer,terms:customer.terms?self.record('terms',customer.terms)?.name||customer.terms:''},last:{}},year=now.slice(0,4)+'-01-01',net=(from:string,to:string)=>text(self.big(`SELECT coalesce(sum(net), 0) AS n FROM sales WHERE customer = ? AND date BETWEEN ? AND ? AND site IN (${marks(sites)})`,party,from,to,...sites)[0].n);
 let aged_:Json[]|undefined;if(self.can('credit.view')){const got=aged(self,{...r,by:'customer',date:''});aged_=got.parties;found.credit=credit(self,{party});found.aged=got.parties.find((row:Json)=>row.party===party)||null;found.open=got.items.filter((row:Json)=>row.party===party)}
 if(self.can('invoices.view'))found.sales={year:net(year,now),before:net(yearBefore(year),yearBefore(now)),products:best(self,'product','products',8,year,now,sites,party)};
 const all=chainOf(self,customer);if(all.length>1)found.chain=chainFigures(self,all,sites,now,aged_);
 for(const [kind,key] of [['quote','quotes'],['order','orders'],['delivery','deliveries'],['return','returns'],['invoice','invoices'],['credit','credits'],['payment','payments']])if(self.can(`${key}.view`))
  found.last[kind]=self.rows(`SELECT payload FROM documents WHERE kind = ? AND customer = ? AND site IN (${marks(sites)}) ORDER BY id DESC LIMIT 5`,kind,party,...sites).map(row=>{const {lines:_,...d}=self.named(JSON.parse(row.payload));return d});
 // The sales invoices in the dates that are asked for, and what is still open on each
 if(r.from!==undefined&&self.can('invoices.view')){const from=dateOf(r.from,'Start date'),to=dateOf(r.to,'End date')||'9999-12-31';if(from>to)no('The end date is before the start date');const open=new Map((found.open as Json[]||[]).map(row=>[row.number,row.open]));
  found.bills=self.rows(`SELECT payload FROM documents WHERE kind = 'invoice' AND customer = ? AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY date DESC, id DESC LIMIT ?`,party,from,to,...sites,LISTED).map(row=>{const {lines:_,...d}=self.named(JSON.parse(row.payload));return {...d,...(found.open&&d.posted?{open:open.get(d.number)||text(ZERO)}:{})}})}
 return found;
}
const yearBefore=(day:string)=>`${Number(day.slice(0,4))-1}${day.endsWith('-02-29')?'-02-28':day.slice(4)}`;

/** The figures of one area over a period, against as many days before it. Each part only for those who may see what it comes from. */
function dashboard(self:Request,r:Json):Json{
 const area=String(r.area),span=String(r.span||'month'),now=today(),month=Number(now.slice(5,7)),starts:Record<string,string>={week:away(-6),month:now.slice(0,8)+'01',quarter:`${now.slice(0,5)}${String(month-(month-1)%3).padStart(2,'0')}-01`,year:now.slice(0,5)+'01-01'};
 if(!['sales','purchasing','stock','accounts'].includes(area))no('Unknown dashboard');if(!Object.hasOwn(starts,span))no('Choose a period');
 const sites=self.scope(r),from=starts[span],shift=(day:string,by:number)=>new Date(Date.parse(day)+by*864e5).toISOString().slice(0,10),days=Math.round((Date.parse(now)-Date.parse(from))/864e5)+1,first=shift(from,-days),end=shift(from,-1),found:Json={from,to:now,days};
 const many=(kind:string,test:string,...values:any[])=>self.row(`SELECT count(*) AS n FROM documents WHERE kind = ? AND ${test} AND site IN (${marks(sites)})`,kind,...values,...sites)!.n;
 const [open,checked,billed]=[WAITING[0][2],WAITING[1][2],WAITING[2][2]],LATER="json_extract(payload,'$.posted') = 0",steps=(all:[string,string,string][])=>all.filter(([,key])=>self.can(`${key}.view`)).map(([kind,,test])=>({kind,count:many(kind,'date BETWEEN ? AND ?',from,now),waiting:test?many(kind,test):null}));
 const waits=(kind:string)=>self.rows(`SELECT payload FROM documents WHERE kind = ? AND ${open} AND site IN (${marks(sites)}) ORDER BY date,id LIMIT 6`,kind,...sites).map(row=>{const d=self.named(JSON.parse(row.payload));return {kind,number:d.number,partyName:d.partyName||'',date:d.date}});
 const move=`((${checked}) OR (${billed}))`,biggest=(sums:Map<string,bigint>,table:string,most=5)=>[...sums].filter(([,net])=>net>ZERO).sort((a,b)=>a[1]>b[1]?-1:a[1]<b[1]?1:least(a[0],b[0])).slice(0,most).map(([code,net])=>({code,name:self.record(table,code)?.name||'',net:text(net)})),plus=(sums:Map<string,bigint>,key:string,value:bigint)=>sums.set(key,(sums.get(key)??ZERO)+value);
 if(area==='sales'){
  if(self.can('invoices.view')){
   const net=(a:string,b:string)=>text(self.big(`SELECT coalesce(sum(net), 0) AS n FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)})`,a,b,...sites)[0].n),posted="json_extract(payload,'$.posted') = 1 AND date BETWEEN ? AND ?";
   found.net={value:net(from,now),before:net(first,end),count:many('invoice',posted,from,now),countBefore:many('invoice',posted,first,end),days:self.big(`SELECT date,sum(net) AS net FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)}) GROUP BY date ORDER BY date`,from,now,...sites).map(row=>({date:row.date,net:text(row.net)}))};
   found.products=best(self,'product','products',5,from,now,sites);found.customers=best(self,'customer','customers',5,from,now,sites);found.sites=best(self,'site','sites',10,from,now,sites);
  }
  found.steps=steps([['quote','quotes',''],['order','orders',open],['delivery','deliveries',move],['invoice','invoices',LATER],['payment','payments',LATER]]);if(self.can('orders.view'))found.waits=waits('order');
 }
 if(area==='purchasing'){
  if(self.can('pinvoices.view')){
   let value=ZERO,before=ZERO,count=0,countBefore=0;const by=new Map<string,bigint>(),on=new Map<string,bigint>();
   for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN ('pinvoice','pcredit') AND json_extract(payload,'$.posted') = 1 AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,first,now,...sites)){
    const d=JSON.parse(row.payload),bill=d.kind==='pinvoice',net=own(saved(d.net),d.rate)*BigInt(bill?1:-1);if(d.date<from){before+=net;if(bill)countBefore++;continue}value+=net;if(bill)count++;plus(by,d.party,net);plus(on,d.date,net);
   }
   found.spent={value:text(value),before:text(before),count,countBefore,days:[...on].sort((a,b)=>least(a[0],b[0])).map(([date,net])=>({date,net:text(net)}))};found.suppliers=biggest(by,'suppliers');
  }
  found.steps=steps([['request','requests',''],['porder','porders',open],['receipt','receipts',move],['pinvoice','pinvoices',LATER],['ppayment','ppayments',LATER]]);if(self.can('porders.view'))found.waits=waits('porder');
 }
 if(area==='stock'&&self.can('stock.view')){
  const products=goods(self),there=held(self,sites),full=new Set<string>();let worth=ZERO;for(const [key,quantity] of there)if(quantity>ZERO){const [code,site]=key.split('\n');full.add(code);worth+=divide(quantity*self.cost(products.get(code)!,site),UNIT)}
  found.now=pending(self,sites);found.warn=self.company!.expiryDays;found.held=full.size;found.kept=[...products.values()].filter(p=>p.stock&&p.active).length;if(self.can('margins.view'))found.worth=text(worth);
  found.low=stockList(self,r).stock.filter((row:Json)=>row.short&&row.active).sort((a:Json,b:Json)=>least(a.code,b.code)||least(a.site,b.site)).slice(0,6).map(({code,name,unit,site,quantity,minimum}:Json)=>({code,name,unit,site,quantity,minimum}));
  found.expiry=expiry(self,{sites:r.sites}).batches.slice(0,6).map(({code,name,site,lot,expiry:until,days:left}:Json)=>({code,name,site,lot,expiry:until,days:left}));
  const sold=speed(self,{sites:r.sites,from,to:now}).products,brief=(row:Json)=>({code:row.code,name:row.name,unit:row.unit,sold:row.sold,quantity:row.quantity,last:row.last}),dormant=sold.filter((row:Json)=>row.state==='Dormant');found.fast=sold.filter((row:Json)=>row.state==='Fast').slice(0,6).map(brief);found.dormant=dormant.slice(0,6).map(brief);found.dormantCount=dormant.length;
 }
 if(area==='accounts'){
  if(self.can('credit.view'))for(const [name,by,table] of [['receivable','customer','customers'],['payable','supplier','suppliers']]){
   const sums:Record<string,bigint>={later:ZERO,d30:ZERO,d60:ZERO,d90:ZERO,over:ZERO,total:ZERO},late=new Map<string,bigint>();for(const row of aged(self,{...r,by,date:''}).parties){for(const key of Object.keys(sums))sums[key]+=saved(row[key]);plus(late,row.party,saved(row.d30)+saved(row.d60)+saved(row.d90)+saved(row.over))}
   found[name]={...Object.fromEntries(Object.entries(sums).map(([key,value])=>[key,text(value)])),overdue:text(sums.d30+sums.d60+sums.d90+sums.over),late:biggest(late,table)};
  }
  if(self.can('entries.view')){
   let came=ZERO,went=ZERO;const inn=new Map<string,bigint>(),out=new Map<string,bigint>(),dates=new Set<string>();
   for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND json_extract(payload,'$.posted') = 1 AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,from,now,...sites)){const d=JSON.parse(row.payload),flow=flowOf(d);dates.add(d.date);if(flow>ZERO){came+=flow;plus(inn,d.date,flow)}else{went-=flow;plus(out,d.date,-flow)}}
   found.flow={in:text(came),out:text(went),bank:text(balanceOf(self,self.company!.bankAccount,sites)),pos:self.company!.posAccount?text(balanceOf(self,self.company!.posAccount,sites)):'',cash:self.company!.cashAccount?text(balanceOf(self,self.company!.cashAccount,sites)):'',days:[...dates].sort(least).map(date=>({date,in:text(inn.get(date)??ZERO),out:text(out.get(date)??ZERO)}))};
  }
  if(self.can('expenses.view')){const by=new Map<string,bigint>();for(const row of self.rows(`SELECT payload FROM documents WHERE kind = 'expense' AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id`,from,now,...sites)){const d=JSON.parse(row.payload);plus(by,d.account,-flowOf(d))}found.expenses=biggest(by,'accounts',8)}
  found.steps=steps([['payment','payments',LATER],['ppayment','ppayments',LATER],['expense','expenses',LATER],['register','registers',WAITING[6][2]]]);
 }
 return found;
}
const paper=(self:Request,number:string):Json|null=>{const row=number?self.row('SELECT payload FROM documents WHERE number = ?',number):undefined;return row?JSON.parse(row.payload):null};
/** The documents each list inquiry goes through. */
const LISTS:Record<string,string[]>={order:['order'],delivery:['delivery'],return:['return'],invoice:['invoice','credit'],porder:['porder'],receipt:['receipt']};
/** The documents of a list inquiry, with where each stands and only those that were asked for. What is left out is named by its state, such as Closed. */
function lists(self:Request,r:Json):Json{
 const by=typeof r.by==='string'&&Object.hasOwn(LISTS,r.by)?r.by:no('Unknown inquiry'),key=(kind:string)=>`${(flow.kinds as Json)[kind].key}.view`,may=LISTS[by].filter(kind=>self.can(key(kind)));if(!may.length)self.need(key(by));
 const buying=by==='porder'||by==='receipt',table=buying?'suppliers':'customers',known=self.can(table+'.view'),owed=by==='invoice'&&self.can('credit.view')?new Map<string,string>(aged(self,{sites:r.sites}).items.map((one:Json)=>[one.number,one.open])):null,home=self.company!.currency;
 const [from,to]=period(r),sites=self.scope(r),code=(name:string,label:string,most=20)=>words(r[name],label,most).toUpperCase(),party=code('party','BP'),least_=code('partyFrom','BP'),most=code('partyTo','BP'),first=code('first','Number',30),last=code('last','Number',30),product=code('product','Product'),user=words(r.user,'User',60).toLowerCase(),rep=words(r.rep,'Sales rep',80).toLowerCase();
 if(r.without!==undefined&&(!Array.isArray(r.without)||r.without.length>20||r.without.some((one:unknown)=>typeof one!=='string')))no('Unknown state');const without=new Set<string>(r.without||[]),found:Json[]=[];let total=0;
 const moves=new Map<string,Json[]>();if(by==='order'||by==='porder')for(const row of self.rows('SELECT payload FROM documents WHERE kind = ?',by==='order'?'delivery':'receipt')){const move=JSON.parse(row.payload);moves.set(move.order,[...(moves.get(move.order)||[]),move])}
 const till=by==='order'&&self.tillOnly()?` AND ${AT_TILL}`:'',branch=by==='porder'?` OR json_extract(payload,'$.from') IN (${marks(sites)})`:'';
 for(const row of self.rows(`SELECT payload FROM documents WHERE kind IN (${marks(may)}) AND date BETWEEN ? AND ? AND (site IN (${marks(sites)})${branch})${till} ORDER BY ${r.sort==='Number'?'number':'date DESC, id DESC'}`,...may,from,to,...sites,...(branch?sites:[]))){
  const d=JSON.parse(row.payload);if(party&&d.party!==party||least_&&d.party<least_||most&&d.party>most||first&&d.number<first||last&&d.number>last||product&&!d.lines.some((line:Json)=>line.product===product)||user&&d.createdBy.toLowerCase()!==user)continue;
  const bp=d.party?self.record(table,d.party):undefined;if(rep&&(bp?.rep||'').toLowerCase()!==rep)continue;
  const more:Json={rep:bp?.rep||'',address:known&&bp?.address||'',phone:known&&bp?.phone||''};let states:string[]=[],lines:Json[]=d.lines;
  if(by==='order'||by==='porder'){
   const direct=d.category==='Direct invoicing',parts=moves.get(d.number)||[],billed=new Map<number,bigint>();for(const move of parts)if(move.bill)for(const line of move.lines)billed.set(line.line,(billed.get(line.line)??ZERO)+saved(line.quantity)-saved(line.deducted));
   lines=lines.map((line,at)=>{const quantity=saved(line.quantity),gone=direct?d.bill?quantity:ZERO:saved(line.delivered),left=d.closed||direct?ZERO:quantity-gone;return {...line,invoiced:text(direct?gone:billed.get(at+1)??ZERO),remaining:text(left>ZERO?left:ZERO),state:d.closed||gone>=quantity?'Closed':'Pending'}});
   const all=lines.every(line=>saved(line.delivered)>=saved(line.quantity)),some=lines.some(line=>saved(line.delivered)>ZERO),charged=direct?!!d.bill:parts.length>0&&parts.every(move=>move.bill),part=parts.some(move=>move.bill);
   if(by==='order'){more.moves=self.can('deliveries.view')?parts.map(move=>move.number):[];more.bills=self.can('invoices.view')?[...new Set([d.bill,...parts.map(move=>move.bill)].filter(Boolean))]:[]}
   more.closing=lines.every(line=>line.state==='Closed')?'Closed':'Not closed';more.deliveryState=direct?'':all?'Totally delivered':some?'Partially delivered':'Not delivered';more.invoiceState=charged&&(direct||all||d.closed)?'Invoiced':part?'Partially invoiced':'Not invoiced';
   states=by==='order'?[d.category,more.closing]:[more.closing,all?'Received':'Not received',more.invoiceState==='Invoiced'?'Invoiced':'Not invoiced'];
  }else if(by==='delivery'){const back=lines.filter(line=>saved(line.returned)>ZERO);more.returnState=!back.length?'Not returned':lines.every(line=>saved(line.returned)>=saved(line.quantity))?'Totally returned':'Partially returned';states=[d.validated?'Validated':'Not validated',d.bill?'Invoiced':'Not invoiced',back.length?'Returned':'Not returned']}
  else if(by==='receipt')states=[d.bill?'Invoiced':'Not invoiced',d.validated?'Posted':'Not posted'];
  else if(by==='invoice'){const open=saved(owed?.get(d.number)||'0');more.paidAmount=owed&&d.kind==='invoice'&&d.posted&&d.currency===home?text(saved(d.total)-open):'';states=[d.kind==='credit'?'Credit memo':'Invoice',d.posted?'Posted':'Not validated']}
  else{const order=self.can('orders.view')?paper(self,d.order):null,move=paper(self,d.move);more.currency=order?.currency||'';more.terms=order?.terms||'';states=[d.credit||d.deducted?'Completed':'Pending'];
   lines=lines.map(line=>{const sold=order?.lines[move?.lines[line.line-1]?.line-1];if(!sold)return line;const net=saved(sold.netPrice),gross=net+divide(net*saved(sold.rate),HUNDRED*UNIT),quantity=saved(line.quantity);return {...line,netPrice:text(net),grossOfTax:text(gross),amount:text(divide(net*quantity,UNIT)),amountWithTax:text(divide(gross*quantity,UNIT)),tax:sold.tax}})}
  if(states.some(state=>without.has(state)))continue;total++;if(found.length<LISTED)found.push({...self.named({...d,lines}),...more});
 }
 return {total,documents:found};
}

export const REPORTS:Record<string,(self:Request,r:Json)=>Json>={'stock.list':stockList,'stock.expiry':expiry,'stock.speed':speed,statement,'invoices.daily':daily,'events.list':activity,alerts,'alerts.seen':alertsSeen,
 'discounts.list':discounts,lists,'sales.table':salesTable,'sales.detail':salesDetail,aged,'cash.customer':cashCustomer,reconcile,credit,cashiers,home,hub,dashboard,waiting,'balances.currency':byCurrency,'entries.account':accountLines,'parties.list':parties};
