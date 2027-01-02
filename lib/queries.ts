// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Queries on the accounts and their follow-up: what was asked about an account, a document or a customer, who has to answer and until when,
// what they said, and how often they were reminded. port/queries.py is the same code in Python: change both together.
import {dateOf,LISTED,no,person,today,words,type Request} from './store';

type Json=Record<string,any>;type User=ReturnType<typeof person>;
export const TABLES='CREATE TABLE IF NOT EXISTS queries (id INTEGER PRIMARY KEY, site TEXT NOT NULL, payload TEXT NOT NULL)';
const LONG=500,ADMIN='Administrator';
/** Who reads the journals may ask, and sees every query of the branches; everyone else sees what they were asked or asked themselves. */
const may=(self:Request,q:Json)=>[q.to,q.by].includes(self.user!.username)||self.can('entries.view')&&self.mine().includes(q.site);
const ends=(self:Request,q:Json)=>q.by===self.user!.username||self.can('entries.create')&&self.mine().includes(q.site);
const daysFrom=(date:string)=>Math.round((Date.parse(today())-Date.parse(date))/864e5);
const users=(self:Request):User[]=>self.rows('SELECT * FROM users ORDER BY name,id').map(person);
const works=(one:User,site:string)=>one.active&&(one.role===ADMIN||one.permissions.length>0&&one.sites.includes(site));
function shown(self:Request,q:Json,names:Map<string,string>):Json{
 const waits=q.state==='Waiting';
 return {...q,kind:q.number?self.row('SELECT kind FROM documents WHERE number = ?',q.number)?.kind||'entry':'',toName:names.get(q.to)||q.to,byName:names.get(q.by)||q.by,accountName:q.account&&self.record('accounts',q.account)?.name||'',partyName:q.party&&(self.record('customers',q.party)||self.record('suppliers',q.party))?.name||'',
  said:q.said.map((one:Json)=>({...one,name:names.get(one.user)||one.user})),days:waits?daysFrom(q.waiting):0,overdue:waits&&q.due<today(),mine:q.to===self.user!.username,ends:ends(self,q)};
}
function held(self:Request,id:unknown):Json{
 const row=/^[1-9]\d{0,11}$/.test(String(id))?self.row('SELECT payload FROM queries WHERE id = ?',Number(id)):undefined,q=row&&JSON.parse(row.payload);
 return q&&may(self,q)?q:no('This query does not exist',404);
}
const put=(self:Request,q:Json)=>self.set('UPDATE queries SET payload = ? WHERE id = ?',JSON.stringify(q),q.id);
const tell=(self:Request,type:string,q:Json,to:string)=>self.log(type,{site:q.site,kind:'query',number:String(q.id),party:q.party},to);
const reply=(self:Request,q:Json):Json=>({query:shown(self,q,new Map(users(self).map(one=>[one.username,one.name])))});
export const QUERIES:Record<string,(self:Request,r:Json)=>Json>={
 'queries.list'(self){
  const all=users(self),names=new Map(all.map(one=>[one.username,one.name])),sites=self.mine(),asks=self.can('entries.view'),found=self.rows('SELECT payload FROM queries ORDER BY id DESC').map(row=>JSON.parse(row.payload)).filter(q=>may(self,q));
  return {total:found.length,queries:found.slice(0,LISTED).map(q=>shown(self,q,names)),
   people:asks?all.filter(one=>one.active&&one.id!==self.user!.id).map(one=>({username:one.username,name:one.name,role:self.owner(one.id)?'Developer':one.role,sites:sites.filter(site=>works(one,site))})).filter(one=>one.sites.length):[]};
 },
 'queries.ask'(self,r){
  self.need('entries.view');const site=self.place(r),account=words(r.account,'Account',20).toUpperCase(),number=words(r.number,'Document',40).toUpperCase(),question=words(r.question,'Question',LONG,true),due=dateOf(r.due,'Answer by',true),to=users(self).find(one=>one.username===r.to);
  let party=words(r.party,'Customer or supplier',20).toUpperCase();
  if(!account&&!number&&!party)no('Choose the account, the document or the customer it is about');if(account&&!self.record('accounts',account))no(`Account ${account} does not exist`);
  if(number){const document=self.row('SELECT site,customer FROM documents WHERE number = ?',number),entry=self.row('SELECT site FROM entries WHERE number = ?',number);if((document||entry)?.site!==site)no(`Document ${number} does not exist at ${site}`);party||=document?.customer||''}
  if(party&&!self.record('customers',party)&&!self.record('suppliers',party)){if(r.party)no(`Customer or supplier ${party} does not exist`);party=''}
  if(!to||!works(to,site))return no(`Choose someone who works at ${site}`);if(to.id===self.user!.id)no('Choose someone else to answer');if(due<today())no('Answer by is before today');
  const q:Json={site,account,number,party,question,to:to.username,by:self.user!.username,date:today(),waiting:today(),due,state:'Waiting',said:[],reminders:0,reminded:'',closedBy:'',closedOn:''};
  self.set('INSERT INTO queries (site,payload) VALUES (?,?)',site,'{}');q.id=self.row('SELECT max(id) AS n FROM queries')!.n;put(self,q);tell(self,'Query asked',q,q.to);return reply(self,q);
 },
 /** The one who was asked answers; anyone else who writes asks again. */
 'queries.say'(self,r){
  const q=held(self,r.id),words_=words(r.text,'Answer',LONG,true),answers=q.to===self.user!.username;if(q.state==='Closed')no('This query is closed');
  q.said.push({user:self.user!.username,date:today(),text:words_});if(answers)q.state='Answered';else{if(q.state==='Answered')q.waiting=today();q.state='Waiting'}
  put(self,q);tell(self,answers?'Query answered':'Query asked',q,answers?q.by:q.to);return reply(self,q);
 },
 'queries.remind'(self,r){
  const q=held(self,r.id);if(!ends(self,q))self.need('entries.view');if(q.state!=='Waiting')no('This query does not wait for an answer');if(q.to===self.user!.username)no('You are the one to answer');
  q.reminders++;q.reminded=today();put(self,q);tell(self,'Query reminder',q,q.to);return reply(self,q);
 },
 'queries.close'(self,r){
  const q=held(self,r.id);if(!ends(self,q))self.need('entries.create');if(q.state==='Closed')no('This query is closed');Object.assign(q,{state:'Closed',closedBy:self.user!.username,closedOn:today()});put(self,q);return reply(self,q);
 },
 'queries.open'(self,r){
  const q=held(self,r.id);if(!ends(self,q))self.need('entries.create');if(q.state!=='Closed')no('This query is not closed');Object.assign(q,{state:q.said.at(-1)?.user===q.to?'Answered':'Waiting',waiting:q.said.at(-1)?.user===q.to?q.waiting:today(),closedBy:'',closedOn:''});put(self,q);return reply(self,q);
 }
};
