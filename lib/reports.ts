// What the figures say: stock, expiry, statements, activity, alerts, margins and the CEO table.
// port/reports.py is the same code in Python: change both together (scripts/check-flow.mjs compares them).
import {count,dateOf,divide,LISTED,marks,own,Refused,type Request,saved,text,today,UNIT,words} from './store';

type Json=Record<string,any>;
const DIMENSIONS=['region','site','group','category','brand','subBrand','item','customer'];
const NEWEST=200,FAST=BigInt(80),ZERO=BigInt(0),HUNDRED=BigInt(100); // Lines shown at once; the share of the units sold that makes a product fast-moving
const no=(message:string):never=>{throw new Refused(message)};
const least=(a:string,b:string)=>a<b?-1:a>b?1:0;
const away=(days:number)=>{const [year,month,day]=today().split('-').map(Number);return new Date(Date.UTC(year,month-1,day+days)).toISOString().slice(0,10)};

/** Every product with the names it is grouped by. */
function goods(self:Request):Map<string,Json>{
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
 for(const [kind,found] of [['order',ordered],['porder',coming],['delivery',ordered]] as [string,Map<string,bigint>][])for(const row of self.rows(`SELECT payload FROM documents WHERE kind = ? AND site IN (${marks(sites)})`,kind,...sites)){
  const document=JSON.parse(row.payload);if(kind==='delivery'?document.validated:document.closed||document.category!=='Normal')continue;
  for(const line of document.lines){const key=`${line.product}\n${document.site}`;found.set(key,(found.get(key)??ZERO)+(saved(line.quantity)-(kind==='delivery'?ZERO:saved(line.delivered)))*BigInt(line.size))}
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
/** What a customer was invoiced and paid, from the posted journals. */
function statement(self:Request,r:Json):Json{
 self.need('statements.view');const party=words(r.party,'Customer',20,true).toUpperCase(),customer=self.record('customers',party),[from,to]=period(r),sites=self.scope(r);if(!customer)return no(`Customer ${party} does not exist`);
 const {supplierAccount,customerAccount}=self.company!,other=supplierAccount!==customerAccount&&self.record('suppliers',party)?supplierAccount:'',where=`FROM entries WHERE customer = ? AND account <> ? AND site IN (${marks(sites)})`,values=[party,other,...sites];
 const worth=(row:Json)=>saved(row.debit)-saved(row.credit),opening=self.rows(`SELECT debit,credit ${where} AND date < ?`,...values,from).reduce((sum,row)=>sum+worth(row),ZERO);let balance=opening;
 const lines=self.rows(`SELECT date,number,site,description,source,debit,credit ${where} AND date BETWEEN ? AND ? ORDER BY date,id`,...values,from,to).map(row=>{balance+=worth(row);return {...row,balance:text(balance)}});
 const unposted=self.row(`SELECT count(*) AS n FROM documents WHERE customer = ? AND kind IN ('invoice','credit','payment') AND json_extract(payload,'$.posted') = 0 AND date <= ? AND site IN (${marks(sites)})`,party,to,...sites)!.n;
 return {customer:Object.fromEntries(['code','name','phone','email','address','taxNumber'].map(key=>[key,customer[key]])),opening:text(opening),lines,closing:text(balance),unposted};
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
/** The bell: what happened that this person may know about, and what needs doing now. */
function alerts(self:Request):Json{
 const sites=self.mine(),wanted=["type IN ('Discount approved','Discount refused') AND person = ?"],now={expired:0,expiring:0,short:0,discounts:0},days=self.company!.expiryDays;
 if(self.can('invoices.view'))wanted.push("type = 'Created' AND kind = 'invoice'");if(self.can('orders.view'))wanted.push("type = 'Samples'");if(self.can('discounts.validate'))wanted.push("type = 'Discount asked'");
 const where=`FROM events WHERE (${wanted.map(one=>`(${one})`).join(' OR ')}) AND site IN (${marks(sites)})`,values=[self.user!.username,...sites],seen=self.row("SELECT value FROM prefs WHERE user = ? AND key = 'seen'",self.user!.id);
 if(self.can('stock.view')){
  for(const row of batches(self,sites,away(days)))now[row.expiry<today()?'expired':'expiring']++;
  const there=held(self,sites);for(const p of self.all('products'))if(p.active)for(const [site,wanted] of Object.entries(p.minimums) as [string,string][])if(sites.includes(site)&&(there.get(`${p.code}\n${site}`)??ZERO)<saved(wanted))now.short++;
 }
 if(self.can('discounts.validate'))now.discounts=self.row(`SELECT count(*) AS n FROM documents WHERE kind = 'invoice' AND json_extract(payload,'$.askedDiscount.state') = 'Waiting' AND site IN (${marks(sites)})`,...sites)!.n;
 return {events:self.rows(`SELECT * ${where} ORDER BY id DESC LIMIT 50`,...values).map(row=>told(self,row)),now,days,unread:self.row(`SELECT count(*) AS n ${where} AND id > ?`,...values,seen?JSON.parse(seen.value):0)!.n};
}
function alertsSeen(self:Request,r:Json):Json{self.keepPref('seen',String(count(String(r.id),'Alert',0,999999999)));return {}}
function discounts(self:Request,r:Json):Json{
 self.need('discounts.view');const sites=self.scope(r);
 return {documents:self.rows(`SELECT payload FROM documents WHERE kind = 'invoice' AND json_extract(payload,'$.askedDiscount.state') IS NOT NULL AND date BETWEEN ? AND ? AND site IN (${marks(sites)}) ORDER BY id DESC LIMIT ?`,...period(r),...sites,LISTED).map(row=>self.named(JSON.parse(row.payload)))};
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
 const picked=Object.entries(chosen(r)),products=goods(self),places=new Map(self.all('sites').map(site=>[site.code,site]));
 const valuesOf=(row:Json):Json=>{const p=products.get(row.product)!,site=places.get(row.site)!;return {region:site.region,site:site.code,group:p.group,category:p.category,brand:p.brand,subBrand:p.subBrand,item:p.code,customer:row.customer}};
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
const yearBefore=(day:string)=>`${Number(day.slice(0,4))-1}${day.endsWith('-02-29')?'-02-28':day.slice(4)}`;

export const REPORTS:Record<string,(self:Request,r:Json)=>Json>={'stock.list':stockList,'stock.expiry':expiry,'stock.speed':speed,statement,'invoices.daily':daily,'events.list':activity,alerts,'alerts.seen':alertsSeen,
 'discounts.list':discounts,'sales.table':salesTable,'sales.detail':salesDetail,aged,credit};
