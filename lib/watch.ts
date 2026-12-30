// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The user log: who came from where, how long they had the app open, what they did, and signs that someone copies the app.
import watch from './watch.json';
import type {Request} from './store';

type Json=Record<string,any>;
/** Whether this is Tote on the internet (lib/cloud.ts), and not on a computer of one's own. */
export const CLOUD=process.env.TOTE_CLOUD==='1';
export type Caller={ip:string;agent:string};
export const NOBODY_THERE:Caller={ip:'127.0.0.1',agent:''};
const SAME=90,NEW=1800,DAYS=180,FAST=300,LISTS=10,MOST=5000;
const TOOLS=new RegExp(watch.tools,'i'),SOURCE=new RegExp(watch.source,'i'),DID=watch.did as Json,TOLD=watch.told as Json,SIGNS=watch.signs as Json;
export const TABLES=`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, session TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL, seconds INTEGER NOT NULL, minute INTEGER NOT NULL, hits INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS visits_session ON visits (session);
 CREATE TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, did TEXT NOT NULL, thing TEXT NOT NULL, detail TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS acts_time ON acts (time);
 CREATE TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, what TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL);`;
/** What is suspicious about a page asked for, or nothing. Tools count only from outside: on this computer they are the owner's own. */
export const suspect=(here:boolean,path:string,agent:string)=>SOURCE.test(path)?'Looked for the source of the app':!here&&(!agent||TOOLS.test(agent))?'Read by a copying tool':'';
const text=(value:unknown)=>typeof value==='string'||typeof value==='number'?String(value).slice(0,100):'';

export function act(self:Request,caller:Caller,did:string,thing='',detail='',who?:{username:string;name:string}){
 const {username,name}=who||self.user!;
 if((did===DID['documents.get']||did===TOLD.screen)&&self.row('SELECT id FROM acts WHERE username = ? AND did = ? AND thing = ? AND detail = ? AND time > ?',username,did,thing,detail,self.now-60))return;
 self.set('INSERT INTO acts (time,username,name,ip,did,thing,detail) VALUES (?, ?, ?, ?, ?, ?, ?)',self.now,username,name,caller.ip,did,thing,detail);
}
/** Keeps one line an hour for the same thing from the same place, with how often. */
export function sign(self:Request,caller:Caller,what:string,detail:string){
 const name=self.user?.name||'',same=self.row('SELECT id FROM signs WHERE what = ? AND ip = ? AND name = ? AND first > ?',what,caller.ip,name,self.now-3600);
 if(same)self.set('UPDATE signs SET last = ?, detail = ?, count = count + 1 WHERE id = ?',self.now,detail.slice(0,200),same.id);
 else if(self.row('SELECT COUNT(*) AS n FROM signs')!.n<MOST)self.set('INSERT INTO signs (first,last,what,ip,agent,name,detail,count) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',self.now,self.now,what,caller.ip,caller.agent.slice(0,200),name,detail.slice(0,200));
}
/** After each request that went well: the time spent, and what was done. */
export function watched(self:Request,r:Json,body:Json,session:string,caller:Caller){
 const action=String(r.action),user=self.user!,last=self.row('SELECT * FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1',session,caller.ip),minute=Math.floor(self.now/60);
 if(last&&self.now-last.last<NEW){
  // The open page asks for news every 20 seconds. A longer silence is a closed or hidden page, and does not count
  const gap=self.now-last.last,hits=last.minute===minute?last.hits+1:1;
  self.set('UPDATE visits SET last = ?, seconds = seconds + ?, minute = ?, hits = ? WHERE id = ?',self.now,r.idle===true||gap>SAME?0:gap,minute,hits,last.id);
  if(hits===FAST)sign(self,caller,'Reads faster than a person',`${FAST} requests in a minute`);
 }else self.set('INSERT INTO visits (session,username,name,ip,agent,started,last,seconds,minute,hits) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1)',session,user.username,user.name,caller.ip,caller.agent.slice(0,200),self.now,self.now,minute);
 if(action.startsWith('signin'))for(const [table,column] of [['visits','last'],['acts','time'],['signs','last']])self.set(`DELETE FROM ${table} WHERE ${column} < ?`,self.now-DAYS*86400);
 const [table,verb]=action.split('.'),saved=verb==='save'&&r.record,did=DID[action]||(saved?'Saved':'');if(!did)return;
 const about=action.startsWith('links.')?self.row('SELECT username FROM users WHERE id = ?',r.user)?.username:body.document?.number??r.record?.code??(action==='users.save'?body.user?.username:undefined)??r.number??r.code??r.until;
 act(self,caller,action==='create'&&r.number?'Changed':did,saved?table:text(r.kind),text(about));
}
/** What only the page can tell: a screen opened, a list downloaded, a page printed or copied. */
export function told(self:Request,r:Json,caller:Caller):Json{
 const what=String(r.what),detail=text(r.detail);if(!Object.hasOwn(TOLD,what))return {};
 act(self,caller,TOLD[what],what==='screen'?'screen':'',detail);if(Object.hasOwn(SIGNS,what))sign(self,caller,SIGNS[what],detail);
 if(what==='download'&&self.row('SELECT COUNT(*) AS n FROM acts WHERE username = ? AND did = ? AND time > ?',self.user!.username,TOLD.download,self.now-600)!.n>=LISTS)sign(self,caller,'Downloads many lists',`${LISTS} or more in 10 minutes`);
 return {};
}
export function log(self:Request,r:Json):Json{
 self.admin();const day=(value:unknown,other:string)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:other,from=day(r.from,'0000-01-01'),to=day(r.to,'9999-12-31'),who=text(r.user);
 const within=(column:string)=>`date(${column},'unixepoch','localtime') BETWEEN ? AND ?`,mine="(? = '' OR username = ?)";
 return {people:self.rows(`SELECT username, name, COUNT(*) AS visits, SUM(seconds) AS seconds, MAX(last) AS last, COUNT(DISTINCT ip) AS places FROM visits WHERE ${within('started')} AND ${mine} GROUP BY username ORDER BY seconds DESC, username`,from,to,who,who),
  visits:self.rows(`SELECT id,username,name,ip,agent,started,last,seconds FROM visits WHERE ${within('started')} AND ${mine} ORDER BY id DESC LIMIT 500`,from,to,who,who),
  acts:self.rows(`SELECT id,time,username,name,ip,did,thing,detail FROM acts WHERE ${within('time')} AND ${mine} ORDER BY id DESC LIMIT 1000`,from,to,who,who),
  signs:self.rows(`SELECT * FROM signs WHERE ${within('last')} ORDER BY last DESC, id DESC LIMIT 200`,from,to)};
}
/** For the bell of an administrator: the signs of copying since they last opened the log. */
export function signs(self:Request):Json{
 self.admin();const seen=Number(self.row("SELECT value FROM prefs WHERE user = ? AND key = 'signs'",self.user!.id)?.value||0),fresh=self.rows('SELECT id,last,what,ip,name,count FROM signs WHERE last > ? ORDER BY last DESC, id DESC',seen);return {unread:fresh.length,signs:fresh.slice(0,3)};
}
export function signsSeen(self:Request):Json{self.admin();self.keepPref('signs',String(self.now));return {}}
export const isHere=(host:string)=>/^(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(host);
/** Where a request comes from. From outside, the service that carries the pages names the address; nobody else can reach this computer. */
export function callerOf(headers:Headers,here:boolean):Caller{const ip=headers.get(CLOUD?'x-real-ip':'cf-connecting-ip')||'';return {ip:here?'127.0.0.1':/^[0-9a-fA-F:.]{2,45}$/.test(ip)?ip:'Unknown',agent:headers.get('user-agent')||''}}
