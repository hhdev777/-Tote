// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The notifications of each person: what the bell shows, what they keep, clear, delete or put off, and what goes to their phone and
// email. port/notices.py does the same in Python: change both together. A message to a phone carries no content: the phone asks for
// it with a key of its own (public/sw.js), so nothing of the company passes through the services of the phone makers.
import {createHash,generateKeyPairSync,randomBytes} from 'node:crypto';
import {mail,no,outside,person,words,type Request} from './store';
import {pending} from './reports';

type Json=Record<string,any>;
export const TABLES=`CREATE TABLE IF NOT EXISTS notices (user INTEGER NOT NULL, item TEXT NOT NULL, state TEXT NOT NULL, until INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (user, item));
 CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY, user INTEGER NOT NULL, key TEXT NOT NULL UNIQUE, endpoint TEXT NOT NULL UNIQUE, name TEXT NOT NULL, made INTEGER NOT NULL, last INTEGER NOT NULL, ends INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, user INTEGER NOT NULL, item TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, query TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS pushkey (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL);`;
/** What happened goes with the documents; the devices and choices go with the people. */
export const PAST=['notices','outbox'],OWN=['devices','pushkey'];
const DAY=86400,HOUR=3600,KEEPS=[0,1,7,30,90],MOST=100,DEVICES=10,ITEM=/^(e[1-9]\d{0,11}|n:(expired|expiring|short|discounts|branches|signs))$/,TODO=['expired','expiring','short'];
const KINDS=['invoices','orders','discounts','queries','stock','signs'],SERVICES=/^https:\/\/(fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]*\.?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[\x21-\x7e]{1,900}$/;
/** Only for the checks, which play the service of a phone maker on this computer. */
const LOCAL=/^http:\/\/127\.0\.0\.1:\d{2,5}\/[\w/-]{1,100}$/;
const digest=(key:string)=>createHash('sha256').update(key).digest('hex'),plural=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;
const grouped=(value:string)=>{const [whole,part='']=value.split('.');return whole.replace(/\B(?=(\d{3})+$)/g,',')+'.'+part.replace(/0+$/,'').padEnd(2,'0')};

// ---- What someone chose
type Choices={keep:number;email:string;mail:boolean;own:boolean;kinds:string[]};
function choicesOf(self:Request,user:number):Choices{
 const found=self.row("SELECT value FROM prefs WHERE user = ? AND key = 'notify'",user);return {keep:30,email:'',mail:false,own:false,kinds:KINDS,...(found?JSON.parse(found.value):{})};
}
/** When someone came with a temporary link, their notifications end with it. */
const ends=(self:Request,user:number):number=>self.row('SELECT expires FROM links WHERE user = ? AND expires > ?',user,self.now)?.expires||0;
const LIVE='(ends = 0 OR ends > ?)';
const mailReady=(self:Request)=>!!(self.company!.mail?.on&&self.company!.mail.people);
/** Works for a moment as someone else, to see what they may see. */
function as<T>(self:Request,row:Json,work:()=>T):T{const before=self.user;self.user=person(row);try{return work()}finally{self.user=before}}
const mark=(self:Request,user:number,item:string)=>self.row('SELECT state,until,count FROM notices WHERE user = ? AND item = ?',user,item);
const put=(self:Request,user:number,item:string,state:string,until=0,count=0)=>{self.set('INSERT INTO notices VALUES (?, ?, ?, ?, ?) ON CONFLICT(user, item) DO UPDATE SET state = excluded.state, until = excluded.until, count = excluded.count',user,item,state,until,count)};

// ---- What the bell shows
/** What happened that this person may know about: a condition on events, with its values. */
function known(self:Request):[string,any[]]{
 const sites=self.mine(),wanted=["type IN ('Discount approved','Discount refused','Query asked','Query answered','Query reminder') AND person = ?"];
 if(self.can('invoices.view'))wanted.push("type IN ('Created','Posted') AND kind = 'invoice'");if(self.can('orders.view'))wanted.push("type = 'Samples'");if(self.can('transfers.create'))wanted.push("type = 'Branch order'");if(self.can('discounts.validate'))wanted.push("type = 'Discount asked'");
 return [`(${wanted.map(one=>`(${one})`).join(' OR ')}) AND site IN (${sites.map(()=>'?').join()||"''"})`,[self.user!.username,...sites]];
}
/** The events of one list: now, snoozed or cleared. */
function listed(self:Request,view:string):[string,any[]]{
 const user=self.user!.id,[may,values]=known(self),{keep}=choicesOf(self,user),cleared=mark(self,user,'*cleared')?.count||0,deleted=mark(self,user,'*deleted')?.count||0,oldest=keep?self.now-keep*DAY:0;
 const from=`FROM events e LEFT JOIN notices n ON n.user = ? AND n.item = 'e' || e.id WHERE ${may}`,all=[user,...values];
 if(view==='snoozed')return [`${from} AND n.state = 'snoozed' AND n.until > ?`,[...all,self.now]];
 if(view==='cleared')return [`${from} AND e.time >= ? AND (n.state = 'cleared' OR n.state IS NULL AND e.id <= ? AND e.id > ?)`,[...all,oldest,cleared,deleted]];
 return [`${from} AND (n.state IN ('kept','back') OR n.state = 'snoozed' AND n.until <= ? OR e.time >= ? AND (n.state = 'here' OR n.state IS NULL AND e.id > ?))`,[...all,self.now,oldest,Math.max(cleared,deleted)]];
}
const partyOf=(self:Request,code:string):string=>(self.record('customers',code)||self.record('suppliers',code)||self.record('sites',code))?.name||'';
/** The bell: what happened that this person may know about, and what needs doing now. */
export function alerts(self:Request,r:Json):Json{
 const user=self.user!.id,view=['snoozed','cleared'].includes(r.view)?r.view:'now',[from,values]=listed(self,view),now=pending(self,self.mine()),days=self.company!.expiryDays,[live,liveOf]=listed(self,'now'),seen=self.row("SELECT value FROM prefs WHERE user = ? AND key = 'seen'",user);
 for(const [key,count] of Object.entries(now) as [string,number][])self.set("UPDATE notices SET count = ? WHERE user = ? AND item = ? AND state = 'cleared' AND count > ?",count,user,'n:'+key,count); // What was cleared comes back as soon as there is more of it
 const hidden=self.rows("SELECT item,state,until,count FROM notices WHERE user = ? AND item LIKE 'n:%'",user).map(row=>({item:row.item.slice(2),snoozed:row.state==='snoozed'&&row.until>self.now,until:row.until,count:row.count})).filter(row=>row.snoozed||row.count>0);
 return {view,events:self.rows(`SELECT e.*, coalesce(n.state,'') AS mark, coalesce(n.until,0) AS until ${from} ORDER BY e.id DESC LIMIT 50`,...values).map(row=>({...row,partyName:partyOf(self,row.party)})),now,days,hidden,
  unread:self.row(`SELECT count(*) AS n ${live} AND (e.id > ? OR n.state IN ('back','snoozed'))`,...liveOf,seen?JSON.parse(seen.value):0)!.n,snoozed:self.row(`SELECT count(*) AS n ${listed(self,'snoozed')[0]}`,...listed(self,'snoozed')[1])!.n};
}
const whole=(value:unknown,name:string,low:number,high:number):number=>typeof value==='number'&&Number.isInteger(value)&&value>=low&&value<=high?value:no(`${name} is not valid`);
export function alertsSeen(self:Request,r:Json):Json{
 const user=self.user!.id,id=/^\d{1,12}$/.test(String(r.id))?Number(r.id):no('Alert is not valid'),{keep}=choicesOf(self,user);self.keepPref('seen',String(id));self.set("UPDATE notices SET state = 'here' WHERE user = ? AND (state = 'back' OR state = 'snoozed' AND until <= ?)",user,self.now);
 // What is over for good leaves no trace here either. The activity report keeps the work of the company
 if(keep)self.set("DELETE FROM notices WHERE user = ? AND state <> 'kept' AND state <> 'snoozed' AND item IN (SELECT 'e' || id FROM events WHERE time < ?)",user,self.now-keep*DAY);return {};
}
/** Keep, clear, delete, put off or bring back; one, or all of a list. */
export function change(self:Request,r:Json):Json{
 const user=self.user!.id,what=String(r.what);
 if(what==='clearAll'||what==='deleteAll'){
  if(what==='clearAll'){const to=whole(r.to,'Alert',0,999999999999);put(self,user,'*cleared','',0,Math.max(to,mark(self,user,'*cleared')?.count||0));self.set("DELETE FROM notices WHERE user = ? AND state IN ('here','back') AND item LIKE 'e%'",user);for(const [key,count] of Object.entries(r.counts&&typeof r.counts==='object'?r.counts:{}))if(ITEM.test('n:'+key))put(self,user,'n:'+key,'cleared',0,whole(count,'Number',0,999999999))}
  else{put(self,user,'*deleted','',0,mark(self,user,'*cleared')?.count||0);self.set("UPDATE notices SET state = 'deleted' WHERE user = ? AND state = 'cleared' AND item LIKE 'e%'",user)}
  return {};
 }
 const item=typeof r.item==='string'&&ITEM.test(r.item)?r.item:no('Alert is not valid'),todo=item.startsWith('n:');
 if(what==='snooze'){put(self,user,item,'snoozed',whole(r.until,'Time',self.now+30,self.now+90*DAY));return {}}
 if(what==='clear'){put(self,user,item,'cleared',0,todo?whole(r.count,'Number',0,999999999):0);return {}}
 if(todo&&what!=='restore')no('This goes when the work is done. It can be cleared or put off.');
 if(what==='restore'&&todo){self.set('DELETE FROM notices WHERE user = ? AND item = ?',user,item);return {}}
 const state=({keep:'kept',unkeep:'here',restore:'here',delete:'deleted'} as Record<string,string>)[what];if(!state)no('Choose what to do with it');put(self,user,item,state);return {};
}

// ---- What each person chose, and their devices
export function settings(self:Request):Json{
 const user=self.user!.id;return {choices:choicesOf(self,user),kinds:KINDS.filter(kind=>kind!=='signs'||self.owner()),mailReady:mailReady(self),publicKey:publicOf(self),address:outside(),devices:self.rows('SELECT id,name,made FROM devices WHERE user = ? ORDER BY id',user)};
}
export function choose(self:Request,r:Json):Json{
 const given=r.choices&&typeof r.choices==='object'?r.choices:{},email=mail(given.email),on=given.mail===true,keep=KEEPS.includes(given.keep)?given.keep:no('Choose how long they stay'),kinds=KINDS.filter(kind=>Array.isArray(given.kinds)&&given.kinds.includes(kind));
 if(on&&ends(self,self.user!.id))no('With a temporary link, notifications cannot go to an email address');
 if(on&&!email)no('Enter the email address for your notifications');self.keepPref('notify',JSON.stringify({keep,email,mail:on,own:given.own===true,kinds}));return settings(self);
}
export function addDevice(self:Request,r:Json):Json{
 const user=self.user!.id,endpoint=typeof r.endpoint==='string'&&(SERVICES.test(r.endpoint)||process.env.TOTE_PUSH_TEST==='1'&&LOCAL.test(r.endpoint))?r.endpoint:no('This browser gave no address for notifications'),name=words(r.name,'Device',60)||'Device',key=randomBytes(32).toString('hex');
 self.set('DELETE FROM devices WHERE endpoint = ? OR NOT '+LIVE,endpoint,self.now);if(self.row('SELECT count(*) AS n FROM devices WHERE user = ?',user)!.n>=DEVICES)no(`Remove a device first: ${DEVICES} is the most`);
 self.set('INSERT INTO devices (user,key,endpoint,name,made,last,ends) VALUES (?, ?, ?, ?, ?, ?, ?)',user,digest(key),endpoint,name,self.now,self.row('SELECT coalesce(max(id),0) AS n FROM outbox')!.n,ends(self,user));return {key,...settings(self)};
}
export function removeDevice(self:Request,r:Json):Json{
 if(typeof r.endpoint==='string')self.set('DELETE FROM devices WHERE user = ? AND endpoint = ?',self.user!.id,r.endpoint);else self.set('DELETE FROM devices WHERE user = ? AND id = ?',self.user!.id,whole(r.id,'Device',1,999999999));return settings(self);
}
export function test(self:Request):Json{const key='TEST '+self.user!.id;if(self.held(key,10))no('Enough tests for now. Try again later.',429);self.miss(key,3600);const reached=tell(self,self.user!.id,'test','Tote notifications work','This is how they will look.','');if(!reached.length)no('Turn them on for a device or by email first');return {reached}}
/** What a device does by itself, with its own key: read what is new, or act on what it shows. Nothing else opens with that key. */
export function byDevice(self:Request,r:Json):Json{
 const device=typeof r.key==='string'&&/^[0-9a-f]{64}$/.test(r.key)?self.row('SELECT * FROM devices WHERE key = ? AND '+LIVE,digest(r.key),self.now):undefined,owner=device&&self.row('SELECT * FROM users WHERE id = ? AND active = 1',device.user);if(!device||!owner)return no('This device is not known',401);
 if(r.action==='device.do')return as(self,owner,()=>change(self,{what:r.what==='snooze'?'snooze':'clear',item:r.item,until:self.now+HOUR,count:pending(self,self.mine())[String(r.item).slice(2)]||0}));
 let found=self.rows('SELECT id,item,title,body,query FROM outbox WHERE user = ? AND id > ? ORDER BY id DESC LIMIT 5',owner.id,device.last).reverse(),again=false;
 if(!found.length){found=self.rows('SELECT id,item,title,body,query FROM outbox WHERE user = ? ORDER BY id DESC LIMIT 1',owner.id);again=true}else self.set('UPDATE devices SET last = ? WHERE id = ?',found.at(-1)!.id,device.id);
 return {again,notices:found.map(({item,title,body,query})=>({item,title,body,query}))};
}

// ---- What goes out
/** Leaves one notification for the phone and the email of someone, as they chose. */
function tell(self:Request,user:number,item:string,title:string,body:string,query:string):string[]{
 const choices=choicesOf(self,user),reached:string[]=[];
 if(self.row('SELECT id FROM devices WHERE user = ? AND '+LIVE+' LIMIT 1',user,self.now)){self.set("DELETE FROM outbox WHERE time < ? AND state <> 'Waiting'",self.now-3*DAY);self.set("INSERT INTO outbox (time,user,item,title,body,query,state,tries) VALUES (?, ?, ?, ?, ?, ?, 'Waiting', 0)",self.now,user,item,title,body,query);reached.push('device')}
 if(choices.mail&&choices.email&&mailReady(self)){const address=outside();self.set("INSERT INTO mails (time,site,number,recipient,subject,body,state,tries,changed,error) VALUES (?,?,?,?,?,?,'Waiting',0,?,'')",self.now,self.company!.site,'',choices.email,title,`${body}\n${address?`\n${address}/${query}\n`:''}\n${self.company!.name}`,self.now);reached.push('email')}
 if(reached.length)self.leaves=true;return reached;
}
const listening=(self:Request)=>self.rows(`SELECT * FROM users WHERE active = 1 AND (id IN (SELECT user FROM devices WHERE ${LIVE})${mailReady(self)?" OR id IN (SELECT user FROM prefs WHERE key = 'notify' AND json_extract(value,'$.mail') = 1)":''}) ORDER BY id`,self.now);
const kindOf=(event:Json)=>event.kind==='query'?'queries':event.type.startsWith('Discount')?'discounts':['Samples','Branch order'].includes(event.type)?'orders':'invoices';
function saying(self:Request,event:Json):[string,string,string]{
 const about=event.kind==='query'?'QUERIES':event.type==='Branch order'?'PURCHASE_ORDERS':event.type==='Samples'||event.kind==='order'?'ORDERS':'INVOICES',title=event.kind==='query'?`${event.type}: ${event.number}`:event.type==='Branch order'?`${partyOf(self,event.party)} orders from the head office: ${event.number}`:event.type==='Samples'?`Samples on order ${event.number}`:event.type.startsWith('Discount')?`${event.type} on ${event.kind==='order'?'order':'invoice'} ${event.number}`:`Invoice ${event.number} ${event.type.toLowerCase()}`;
 return [title,[self.record('sites',event.site)?.name||event.site,partyOf(self,event.party),event.amount&&`${grouped(event.amount)} ${event.currency}`,self.row('SELECT name FROM users WHERE username = ?',event.user)?.name||event.user].filter(Boolean).join(' · '),`?screen=${about}&number=${encodeURIComponent(event.number)}`];
}
/** After each request that went well: tells who wants to know about what it did. */
export function gather(self:Request){
 for(const [table,item] of [['events','*events'],['signs','*signs']]){
  const last=self.row(`SELECT coalesce(max(id),0) AS n FROM ${table}`)!.n,was=mark(self,0,item)?.count;if(was===last)continue;put(self,0,item,'',0,last);if(was===undefined||last<was)continue; // The first time, or after clearing: what was there is not news
  const people=listening(self);if(!people.length)continue;
  for(const row of self.rows(`SELECT * FROM ${table} WHERE id > ? ORDER BY id LIMIT ?`,was,MOST))for(const one of people){
   const choices=choicesOf(self,one.id);
   if(table==='signs'){if(!row.own&&self.owner(one.id)&&choices.kinds.includes('signs'))tell(self,one.id,'n:signs',row.what,[row.name||'Not signed in',row.ip==='127.0.0.1'?'This computer':row.ip].join(' · '),'?screen=USER_LOG');continue}
   if(!choices.kinds.includes(kindOf(row))||row.user===one.username&&!choices.own)continue;
   as(self,one,()=>{const [may,values]=known(self);if(self.row(`SELECT id FROM events WHERE id = ? AND ${may}`,row.id,...values))tell(self,one.id,'e'+row.id,...saying(self,row))});
  }
 }
}
/** Now and then, also when nobody has the app open: what was put off comes back, and what the calendar or the stock changed is told. */
export function tick(self:Request){
 for(const row of self.rows("SELECT * FROM notices WHERE state = 'snoozed' AND until <= ? LIMIT ?",self.now,MOST)){
  if(row.item.startsWith('n:'))self.set('DELETE FROM notices WHERE user = ? AND item = ?',row.user,row.item);else put(self,row.user,row.item,'back');
  const one=self.row('SELECT * FROM users WHERE id = ? AND active = 1',row.user);if(!one)continue;
  if(row.item.startsWith('e')){const event=self.row('SELECT * FROM events WHERE id = ?',Number(row.item.slice(1)));if(event)tell(self,one.id,row.item,...saying(self,event))}
  else if(row.item==='n:signs'){if(self.owner(one.id))tell(self,one.id,row.item,'Signs that someone copies the app','You asked to be told again.','?screen=USER_LOG')}
  else as(self,one,()=>{const now=pending(self,self.mine()),key=row.item.slice(2);if(now[key])tell(self,one.id,row.item,need(self,key,now[key]),'You asked to be told again.',`?screen=${PLACE[key]}`)});
 }
 for(const one of listening(self)){
  if((mark(self,one.id,'*checked')?.until||0)>self.now)continue;put(self,one.id,'*checked','',self.now+HOUR);if(!choicesOf(self,one.id).kinds.includes('stock'))continue;
  as(self,one,()=>{const now=pending(self,self.mine());for(const key of TODO){const was=mark(self,one.id,'w:'+key)?.count||0;if(now[key]!==was)put(self,one.id,'w:'+key,'',0,now[key]);if(now[key]>was)tell(self,one.id,'n:'+key,need(self,key,now[key]),self.company!.name,`?screen=${PLACE[key]}`)}});
 }
}
const PLACE:Record<string,string>={expired:'EXPIRY',expiring:'EXPIRY',short:'MINIMUM',discounts:'DISCOUNTS',branches:'STOCK_TRANSFERS'};
const need=(self:Request,key:string,count:number)=>key==='expired'?plural(count,'batch has expired','batches have expired'):key==='expiring'?`${plural(count,'batch expires','batches expire')} within ${self.company!.expiryDays} days`:key==='short'?plural(count,'item is below its minimum stock','items are below their minimum stock'):key==='branches'?plural(count,'branch order to send','branch orders to send'):plural(count,'discount waits for approval','discounts wait for approval');

// ---- The key that shows the services of the phone makers who sends (RFC 8292)
function keyOf(self:Request):Json{
 const kept=self.row('SELECT payload FROM pushkey');if(kept)return JSON.parse(kept.payload);
 const {d,x,y}=generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}) as Json;self.set('INSERT INTO pushkey VALUES (1, ?)',JSON.stringify({d,x,y}));return {d,x,y};
}
const publicOf=(self:Request)=>{const {x,y}=keyOf(self);return Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url')};
/** The devices to wake, taken so that no other program wakes them too. */
export function claim(self:Request):Json{
 const ids=self.rows("SELECT id FROM outbox WHERE state = 'Waiting' AND time > ? ORDER BY id LIMIT ?",self.now-DAY,MOST).map(row=>row.id);if(!ids.length)return {devices:[]};const list=ids.join();
 const devices=self.rows(`SELECT id,endpoint FROM devices WHERE ${LIVE} AND user IN (SELECT user FROM outbox WHERE id IN (${list})) ORDER BY id`,self.now);self.set(`UPDATE outbox SET state = 'Sent', tries = tries + 1 WHERE id IN (${list})`);return {ids,devices,key:keyOf(self),publicKey:publicOf(self),from:outside()};
}
/** Forgets devices that are gone. What reached nobody waits for another try, three times at most. */
export function settle(self:Request,ids:number[],gone:number[],reached:boolean){
 for(const id of gone)self.set('DELETE FROM devices WHERE id = ?',id);if(!reached)self.set(`UPDATE outbox SET state = CASE WHEN tries < 3 THEN 'Waiting' ELSE 'Failed' END WHERE id IN (${ids.map(Number).join()||0})`);
}
