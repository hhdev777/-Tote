// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The bank entries. A bank receipt takes one sum from a customer for several of their orders; a bank payment gives back what credit memos are
// worth. Each line is a customer payment of its own order, so balances, ageing and registers count it as always; `bank` ties the lines together.
import kinds from './kinds.json';
import {money,no,saved,text,words,type Request,waits} from './store';

type Json=Record<string,any>;
const ZERO=BigInt(0),MOST=200,SALE=kinds.sides.sale as Json;
const outOf=(r:Json):boolean=>{if(!['in','out'].includes(r.way))no('Choose a bank payment or a bank receipt');return r.way==='out'};
/** The lines of one entry, or of all of them, within one's own branches. */
function linesOf(self:Request,r:Json,number?:unknown):Json[]{
 const out=outOf(r),found=self.near('payment',r).filter(one=>one.bank&&!!one.refund===out&&(number===undefined||one.bank===number));
 if(number!==undefined&&!found.length)no('This bank entry does not exist',404);return number===undefined?found:found.reverse();
}
function entry(self:Request,lines:Json[]):Json{
 const one=self.named(lines[0]);return {number:one.bank,date:one.date,site:one.site,party:one.party,partyName:one.partyName,method:one.method,register:one.register,reference:one.reference,description:one.description||'',currency:one.currency,rate:one.rate,refund:!!one.refund,
  amount:text(lines.reduce((sum,line)=>sum+saved(line.amount),ZERO)),posted:lines.every(line=>line.posted),createdBy:one.createdBy,postedBy:one.postedBy||'',bankAccount:one.bankAccount||'',bankName:one.bankName||'',entries:lines.map(line=>line.entry).filter(Boolean)};
}
/** What was already given back of a credit memo. */
const given=(self:Request,credit:string)=>self.every('payment').filter(one=>one.credit===credit).reduce((sum,one)=>sum+saved(one.amount),ZERO);
/** What can still be received or given back: orders that are not paid, or credit memos whose order was paid too much. */
function open(self:Request,r:Json):Json[]{
 const mine=(d:Json)=>r.party===undefined||r.party===''||d.party===r.party;
 if(!outOf(r)){
  const bills=self.every('invoice');return self.near('order',r).filter(d=>mine(d)&&self.seen(d)&&!waits(d)).map(d=>({d,left:self.balance(d)})).filter(one=>one.left>ZERO).map(({d,left})=>{
   const own=bills.filter(one=>one.order===d.number),due=own.map(one=>(one.due||one.date) as string).sort()[0]||'';
   return {number:d.number,type:'Order',order:d.number,bills:own.map(one=>one.number),date:d.date,due,site:d.site,party:d.party,currency:d.currency,total:d.total,left:text(left)};
  }).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:a.date<b.date?-1:a.date>b.date?1:0);
 }
 const over=new Map<string,bigint>();
 return self.near('credit',r).filter(mine).map(d=>{
  if(!over.has(d.order))over.set(d.order,-self.balance(self.load(d.order,'order')));
  const room=over.get(d.order)!,worth=saved(d.total)-given(self,d.number),left=worth<room?worth:room;if(left>ZERO)over.set(d.order,room-left);
  return {number:d.number,type:'Credit memo',order:d.order,bills:[d.bill],date:d.date,due:'',site:d.site,party:d.party,currency:d.currency,total:d.total,left:text(left)};
 }).filter(one=>saved(one.left)>ZERO);
}
export const BANK:Record<string,(self:Request,r:Json)=>Json>={
 'bank.list'(self,r){
  self.need('payments.view');const by=new Map<string,Json[]>();for(const line of linesOf(self,r))by.set(line.bank,[...(by.get(line.bank)||[]),line]);
  return {entries:[...by.values()].map(lines=>entry(self,lines))};
 },
 'bank.get'(self,r){
  self.need('payments.view');const lines=linesOf(self,r,String(r.number??'')),bills=self.every('invoice'),party=self.record('customers',lines[0].party)!;
  return {entry:entry(self,lines),party:{name:party.name,address:party.address||'',phone:party.phone||'',email:party.email||''},
   lines:lines.map(line=>({number:line.number,type:line.refund?'Credit memo':'Order',from:line.credit||line.order,order:line.order,bills:line.credit?[self.load(line.credit,'credit').bill]:bills.filter(one=>one.order===line.order).map(one=>one.number),site:line.site,currency:line.currency,amount:line.amount,entry:line.entry}))};
 },
 /** The customers there is something for, and what each has open. */
 'bank.open'(self,r){
  self.need('payments.create');self.repay('payment',outOf(r),'create');const lines=open(self,r),codes=new Set(lines.map(line=>line.party));
  return {lines,parties:self.all('customers').filter(one=>codes.has(one.code)).map(one=>({code:one.code,name:one.name,phone:one.phone||'',address:one.address||''})),tills:self.tills(),banks:self.banking()};
 },
 'bank.make'(self,r){
  self.need('payments.create');const out=outOf(r);self.repay('payment',out,'create');if(!Array.isArray(r.lines)||!r.lines.length||r.lines.length>MOST)no('Give at least one line an amount');
  const free=open(self,r),seen=new Set<string>(),wanted=(r.lines as Json[]).map(line=>{
   const found=free.find(one=>one.number===line?.number);if(!found)return no(`${out?'Credit memo':'Order'} ${String(line?.number).slice(0,40)} has nothing open for this customer`);if(seen.has(found.number))no(`${found.number} is there twice`);seen.add(found.number);
   const amount=money(line.amount,'Amount');if(amount<=ZERO)no('Amount must be above 0');if(amount>saved(found.left))no(`Only ${found.left} is open on ${found.number}`);return {found,amount};
  }),first=wanted[0].found;
  if(wanted.some(one=>one.found.party!==first.party||one.found.site!==first.site||one.found.currency!==first.currency))no('One entry is for one customer, one branch and one currency');
  const description=words(r.description,'Description',200),made=wanted.map(({found,amount})=>self.pay('payment',SALE,{order:found.order,refund:out,amount:text(amount),method:r.method,bankAccount:r.bankAccount,date:r.date,reference:r.reference}).number as string);
  made.forEach((number,at)=>{const line=self.load(number,'payment');Object.assign(line,{bank:made[0],description,...(out?{credit:wanted[at].found.number}:{})});self.change(line)});
  return {number:made[0]};
 },
 'bank.post'(self,r){self.need('payments.post');const lines=linesOf(self,r,String(r.number??'')).filter(line=>!line.posted);if(!lines.length)no(`${r.number} is already posted`);for(const line of lines)self.postDocument('payment',line.number);return {number:r.number}},
 'bank.delete'(self,r){self.need('payments.delete');for(const line of linesOf(self,r,String(r.number??'')))self.remove('payment',line.number);return {}}
};
/** A line is posted and deleted only with its whole entry. */
export const alone=(d:Json)=>{if(d.bank)no(`${d.number} is part of bank ${d.refund?'payment':'receipt'} ${d.bank}: do it there`)};
