// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Sales by anything, over any days, next to any others: what the home page, the customer map, the board, the overview and the
// weekly brief are drawn from. And where each customer is.
// port/figures.py is the same code in Python: change both together (scripts/check-figures.mjs compares them).
import {DIMENSIONS,goods} from './reports';
import {dateOf,marks,no,type Request,text,today,words,ZERO} from './store';

type Json=Record<string,any>;
const ASKED=40,STRETCHES=62,MANY=5000; // Questions at once; stretches a period is cut in; customers in one list
const SPOT=/^-?\d{1,3}(\.\d+)?$/;
const SEES=['invoices.view','ceo.view','margins.view'],sees=(self:Request)=>SEES.some(one=>self.can(one));

/** A degree as kept: six decimals at most, about ten centimetres. */
function degree(value:unknown,name:string,most:number):string{
 const typed=words(value,name,24);if(!typed)return '';if(!SPOT.test(typed)||Math.abs(Number(typed))>most)no(`${name} must be a number from -${most} to ${most}`);
 const [whole,part='']=typed.split('.'),kept=part.slice(0,6).replace(/0+$/,'');return (Number(whole)||!typed.startsWith('-')?String(Number(whole)):kept?'-0':'0')+(kept?'.'+kept:'');
}
/** Where a customer is and who looks after it. What is not given stays as it was. */
export function whereabouts(given:Json,before:Json|undefined):Json{
 const of=(name:string)=>given[name]===undefined?before?.[name]??'':given[name],lat=degree(of('lat'),'Latitude',90),lng=degree(of('lng'),'Longitude',180);
 if(!lat!==!lng)no('Give both the latitude and the longitude');return {area:words(of('area'),'Area',60),rep:words(of('rep'),'Sales rep',60),lat,lng};
}
type Sum={net:bigint;quantity:bigint;bills:Set<string>;customers:Set<string>};
const empty=():Sum=>({net:ZERO,quantity:ZERO,bills:new Set(),customers:new Set()});
const shown=(sum:Sum):Json=>({net:text(sum.net),quantity:text(sum.quantity),invoices:sum.bills.size,customers:sum.customers.size});
type Line={key:string;name:string;now:Sum;then:Sum;course:Sum[];past:Sum[]};
/** The answers to several questions at once: {from,to,cfrom,cto,by,filters,course,past,top}. */
function figures(self:Request,r:Json):Json{
 if(!sees(self))self.need('invoices.view');const asked=r.queries;if(!Array.isArray(asked)||!asked.length||asked.length>ASKED)return no('Ask for 1 to 40 figures at a time');
 const sites=self.scope(r),products=goods(self),places=new Map(self.all('sites').map(site=>[site.code,site])),people=new Map(self.all('customers').map(one=>[one.code,one])),read=new Map<string,Json[]>();
 const span=(one:any):[string,string]=>{const from=dateOf(one?.from,'Start date',true),to=dateOf(one?.to,'End date',true);if(from>to)no('The start date is after the end date');return [from,to]};
 const sold=([from,to]:[string,string]):Json[]=>{const key=from+to;if(!read.has(key))read.set(key,self.big(`SELECT date,number,kind,site,product,customer,sum(net) AS net,sum(quantity) AS quantity FROM sales WHERE date BETWEEN ? AND ? AND site IN (${marks(sites)}) GROUP BY number,product`,from,to,...sites));return read.get(key)!};
 return {today:today(),results:asked.map((one:any)=>{
  if(!one||typeof one!=='object')return no('Unknown question');const by=String(one.by??''),filters=one.filters??{},top=one.top===undefined?MANY:Number(one.top);
  if(by&&!DIMENSIONS.includes(by)||typeof filters!=='object'||Array.isArray(filters)||!Number.isInteger(top)||top<1||top>MANY)no('Unknown question');
  const picked=Object.entries(filters as Record<string,string[]>);for(const [key,values] of picked)if(!DIMENSIONS.includes(key)||!Array.isArray(values)||values.length>2000||values.some(value=>typeof value!=='string'))no('Unknown filter');
  const cut=(list:any)=>{if(list===undefined||list===null)return [];if(!Array.isArray(list)||list.length>STRETCHES)return no('Too many stretches');return list.map(span)},course=cut(one.course),past=cut(one.past);
  const fresh=(key:string,name:string):Line=>({key,name,now:empty(),then:empty(),course:course.map(empty),past:past.map(empty)}),total=fresh('','Total'),found=new Map<string,Line>();
  const collect=(range:[string,string],when:'now'|'then',cuts:[string,string][],into:'course'|'past')=>{for(const row of sold(range)){
   const p=products.get(row.product)!,site=places.get(row.site)!,who=people.get(row.customer),values:Json={region:site.region,site:site.code,group:p.group,category:p.category,brand:p.brand,subBrand:p.subBrand,item:p.code,customer:row.customer,area:who?.area||'',rep:who?.rep||''};
   if(!picked.every(([key,wanted])=>!wanted.length||wanted.includes(values[key])))continue;
   const lines=[total];if(by){const key=values[by];if(!found.has(key))found.set(key,fresh(key,by==='customer'?who?.name||key:by==='site'?site.name:by==='category'?p.categoryName:by==='brand'?p.brandName:by==='item'?p.name:key));lines.push(found.get(key)!)}
   const at=cuts.findIndex(([from,to])=>row.date>=from&&row.date<=to);
   for(const line of lines)for(const sum of at<0?[line[when]]:[line[when],line[into][at]]){sum.net+=row.net;sum.quantity+=row.quantity;if(row.kind==='invoice')sum.bills.add(row.number);if(row.net>ZERO)sum.customers.add(row.customer)}
  }};
  collect(span(one),'now',course,'course');if(one.cfrom)collect(span({from:one.cfrom,to:one.cto}),'then',past,'past');
  const say=(line:Line):Json=>({key:line.key,name:line.name,now:shown(line.now),then:shown(line.then),...(course.length?{course:line.course.map(shown)}:{}),...(past.length?{past:line.past.map(shown)}:{})}),more=(a:bigint,b:bigint)=>a>b?-1:a<b?1:0;
  const rows=[...found.values()].sort((a,b)=>more(a.now.net,b.now.net)||more(a.then.net,b.then.net)||(a.key<b.key?-1:1));return {total:say(total),count:rows.length,rows:rows.slice(0,top).map(say)};
 })};
}
/** Every customer with its place, the branch it buys most from, and when it first and last bought. */
function map(self:Request,r:Json):Json{
 if(!self.can('ceo.view'))self.need('customers.view');const sites=self.scope(r),found=new Map<string,Json>(),may=sees(self);
 for(const row of self.big(`SELECT customer,site,sum(net) AS net,min(CASE WHEN kind = 'invoice' THEN date END) AS first,max(CASE WHEN kind = 'invoice' THEN date END) AS last FROM sales WHERE site IN (${marks(sites)}) GROUP BY customer,site ORDER BY customer,site`,...sites)){
  const one=found.get(row.customer)||{site:'',net:null,first:'',last:''};if(one.net===null||row.net>one.net){one.net=row.net;one.site=row.site}
  if(row.first&&(!one.first||row.first<one.first))one.first=row.first;if(row.last&&row.last>one.last)one.last=row.last;found.set(row.customer,one)}
 return {customers:self.all('customers').map(one=>{const sold=found.get(one.code);return {code:one.code,name:one.name,active:one.active,area:one.area||'',rep:one.rep||'',lat:one.lat||'',lng:one.lng||'',site:sold?.site||'',...(may?{first:sold?.first||'',last:sold?.last||''}:{})}})};
}
/** A list of places for customers there already are. All of it is kept, or nothing. */
function places(self:Request,r:Json):Json{
 self.need('customers.modify');const rows=r.rows;if(!Array.isArray(rows)||!rows.length||rows.length>MANY)return no('The list must have 1 to 5000 customers');const seen=new Set<string>();
 rows.forEach((row:any,at:number)=>{
  const line=`Line ${at+1}: `;if(!row||typeof row!=='object')no(line+'nothing is given');const code=words(row.code,'Customer',20).toUpperCase(),held=code?self.record('customers',code):undefined;
  if(!held)no(`${line}customer ${code} does not exist`);if(seen.has(code))no(`${line}customer ${code} is there twice`);seen.add(code);
  let kept:Json;try{kept=whereabouts(row,held)}catch(problem){return no(line+(problem as Error).message)}self.set('UPDATE customers SET payload = ? WHERE code = ?',JSON.stringify({...held,...kept}),code)});
 return {changed:rows.length};
}
export const FIGURES:Record<string,(self:Request,r:Json)=>Json>={figures,'customers.map':map,'customers.places':places};
