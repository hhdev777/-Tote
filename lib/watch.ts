// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The user log: who came from where, how long they had the app open, what they did, and signs that someone copies the app.
import {createHash,randomBytes} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import watch from './watch.json';
import type {Request} from './store';

type Json=Record<string,any>;
/** Whether this is Tote on the internet (lib/cloud.ts), and not on a computer of one's own. */
export const CLOUD=process.env.TOTE_CLOUD==='1';
export type Caller={ip:string;agent:string;/** What the owner's own devices carry. */own?:string};
// Browsers share cookies between ports, so a second company on this computer needs a name of its own (scripts/trial.mjs)
export const COOKIE=/^[a-z_]{1,40}$/.test(process.env.TOTE_COOKIE||'')?process.env.TOTE_COOKIE!:'tote_session';
const OWN=new RegExp(`(?:^|; )${COOKIE}_own=([0-9a-f]{64})(?:;|$)`),UNKNOWN='Opened under an unknown address';
/** The hosting service opens each new copy of the app under an address of its own. That is nobody copying. */
const HOSTING=CLOUD&&process.env.VERCEL_PROJECT_PRODUCTION_URL?.endsWith('.vercel.app')?process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/\.vercel\.app$/,'-'):'';
export const NOBODY_THERE:Caller={ip:'127.0.0.1',agent:''};
const SAME=90,NEW=1800,DAYS=180,FAST=300,LISTS=10,MOST=5000;
const TOOLS=new RegExp(watch.tools,'i'),SOURCE=new RegExp(watch.source,'i'),DID=watch.did as Json,TOLD=watch.told as Json,SIGNS=watch.signs as Json;
export const TABLES=`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, session TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL, seconds INTEGER NOT NULL, minute INTEGER NOT NULL, hits INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS visits_session ON visits (session);
 CREATE TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, did TEXT NOT NULL, thing TEXT NOT NULL, detail TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS acts_time ON acts (time);
 CREATE TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, what TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS mine (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, agent TEXT NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL);`;
/** Which visits are the owner's own, and which visit each thing was done in. Older databases get the columns the first time. */
export function upgrade(db:DatabaseSync){
 const ready=()=>db.prepare("SELECT 1 AS n FROM pragma_table_info('acts') WHERE name = 'visit'").get();if(ready())return;
 db.exec('BEGIN IMMEDIATE');
 try{if(!ready())db.exec('ALTER TABLE visits ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE signs ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE acts ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE acts ADD COLUMN visit INTEGER NOT NULL DEFAULT 0; CREATE INDEX acts_visit ON acts (visit)');db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
}
const digest=(key:string)=>createHash('sha256').update(key).digest('hex');
/** Whether a request comes from a device the owner marked as their own. */
const own=(self:Request,caller:Caller)=>caller.own&&self.row('SELECT 1 AS n FROM mine WHERE key = ?',digest(caller.own))?1:0;
/** What was done in a visit. Before the visit was kept with it: by the same person, from the same place, in that time. */
const OF='(a.visit = v.id OR a.visit = 0 AND a.username = v.username AND a.ip = v.ip AND a.time BETWEEN v.started AND v.last)';
/** Leaves out what the hosting service did before it was known. */
const NOISE=/^[a-z0-9-]+$/.test(HOSTING)?` AND NOT (what = '${UNKNOWN}' AND detail LIKE '${HOSTING}%.vercel.app')`:'';
/** What is suspicious about a page asked for, or nothing. Tools count only from outside: on this computer they are the owner's own. */
export const suspect=(here:boolean,path:string,agent:string)=>SOURCE.test(path)?'Looked for the source of the app':!here&&(!agent||TOOLS.test(agent))?'Read by a copying tool':'';
const text=(value:unknown)=>typeof value==='string'||typeof value==='number'?String(value).slice(0,100):'';

export function act(self:Request,caller:Caller,did:string,thing='',detail='',who?:{username:string;name:string}){
 const {username,name}=who||self.user!;
 if((did===DID['documents.get']||did===TOLD.screen)&&self.row('SELECT id FROM acts WHERE username = ? AND did = ? AND thing = ? AND detail = ? AND time > ?',username,did,thing,detail,self.now-60))return;
 // Refused at the door is in nobody's visit (-1). 0 is only what was kept before visits were
 const visit=who?-1:self.row('SELECT id FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1',self.session,caller.ip)?.id||0;
 self.set('INSERT INTO acts (time,username,name,ip,did,thing,detail,own,visit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',self.now,username,name,caller.ip,did,thing,detail,own(self,caller),visit);
}
/** Keeps one line an hour for the same thing from the same place, with how often. */
export function sign(self:Request,caller:Caller,what:string,detail:string){
 if(HOSTING&&what===UNKNOWN&&detail.startsWith(HOSTING)&&detail.endsWith('.vercel.app'))return;
 const name=self.user?.name||'',mine=own(self,caller),same=self.row('SELECT id FROM signs WHERE what = ? AND ip = ? AND name = ? AND own = ? AND first > ?',what,caller.ip,name,mine,self.now-3600);
 if(same)self.set('UPDATE signs SET last = ?, detail = ?, count = count + 1 WHERE id = ?',self.now,detail.slice(0,200),same.id);
 else if(self.row('SELECT COUNT(*) AS n FROM signs')!.n<MOST)self.set('INSERT INTO signs (first,last,what,ip,agent,name,detail,count,own) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',self.now,self.now,what,caller.ip,caller.agent.slice(0,200),name,detail.slice(0,200),mine);
}
/** After each request that went well: the time spent, and what was done. */
export function watched(self:Request,r:Json,body:Json,session:string,caller:Caller){
 self.session=session;const action=String(r.action),user=self.user!,last=self.row('SELECT * FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1',session,caller.ip),minute=Math.floor(self.now/60);
 if(last&&self.now-last.last<NEW){
  // The open page asks for news every 20 seconds. A longer silence is a closed or hidden page, and does not count
  const gap=self.now-last.last,hits=last.minute===minute?last.hits+1:1;
  self.set('UPDATE visits SET last = ?, seconds = seconds + ?, minute = ?, hits = ? WHERE id = ?',self.now,r.idle===true||gap>SAME?0:gap,minute,hits,last.id);
  if(hits===FAST)sign(self,caller,'Reads faster than a person',`${FAST} requests in a minute`);
 }else self.set('INSERT INTO visits (session,username,name,ip,agent,started,last,seconds,minute,hits,own) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?)',session,user.username,user.name,caller.ip,caller.agent.slice(0,200),self.now,self.now,minute,own(self,caller));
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
/** Puts a visit, and what was done in it, with the owner's own or back with the others. Nothing is ever removed. */
function whose(self:Request,visit:Json,mine:number){
 self.set('UPDATE visits SET own = ? WHERE id = ?',mine,visit.id);self.set(`UPDATE acts SET own = ? WHERE id IN (SELECT a.id FROM acts a, visits v WHERE v.id = ? AND ${OF})`,mine,visit.id);
 self.set('UPDATE signs SET own = ? WHERE ip = ? AND agent = ? AND name = ? AND first <= ? AND last >= ?',mine,visit.ip,visit.agent,visit.name,visit.last,visit.started);
}
/** The owner's own devices: what comes from them is kept, but stands apart. Earlier visits of the same device from the same place go with it. */
export function mine(self:Request,r:Json,caller:Caller):Json{
 self.admin();if(r.stop!==undefined){self.set('DELETE FROM mine WHERE id = ?',Number(r.stop)||0);return {moved:0}}
 if(!own(self,caller)){
  self.set('DELETE FROM mine WHERE id NOT IN (SELECT id FROM mine ORDER BY id DESC LIMIT 19)');caller.own=self.ownKey=randomBytes(32).toString('hex');
  self.set('INSERT INTO mine (key,agent,name,made) VALUES (?, ?, ?, ?)',digest(self.ownKey),caller.agent.slice(0,200),self.user!.name,self.now);
 }
 const before=self.rows('SELECT * FROM visits WHERE own = 0 AND ip = ? AND agent = ?',caller.ip,caller.agent.slice(0,200));for(const visit of before)whose(self,visit,1);return {moved:before.length};
}
export function setVisit(self:Request,r:Json):Json{self.admin();const visit=self.row('SELECT * FROM visits WHERE id = ?',Number(r.visit)||0);if(visit)whose(self,visit,r.own===true?1:0);return {}}
export function log(self:Request,r:Json,caller:Caller):Json{
 self.admin();const day=(value:unknown,other:string)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:other,from=day(r.from,'0000-01-01'),to=day(r.to,'9999-12-31'),who=text(r.user);
 const within=(column:string)=>`date(${column},'unixepoch','localtime') BETWEEN ? AND ?`,mine="(? = '' OR username = ?)"+(r.mine===true?'':' AND own = 0'),visit=Number(r.visit)||0;
 return {people:self.rows(`SELECT username, name, COUNT(*) AS visits, SUM(seconds) AS seconds, MAX(last) AS last, COUNT(DISTINCT ip) AS places FROM visits WHERE ${within('started')} AND ${mine} GROUP BY username ORDER BY seconds DESC, username`,from,to,who,who),
  visits:self.rows(`SELECT id,username,name,ip,agent,started,last,seconds,own,(SELECT a.did FROM acts a WHERE ${OF} AND a.did IN ('Signed in','Signed in with a link') ORDER BY a.id LIMIT 1) AS way,(SELECT count(*) FROM acts a WHERE ${OF}) AS steps FROM visits v WHERE ${within('started')} AND ${mine} ORDER BY id DESC LIMIT 500`,from,to,who,who),
  acts:visit?self.rows(`SELECT a.id,a.time,a.username,a.name,a.ip,a.did,a.thing,a.detail FROM acts a, visits v WHERE v.id = ? AND ${OF} ORDER BY a.id LIMIT 1000`,visit):self.rows(`SELECT id,time,username,name,ip,did,thing,detail FROM acts WHERE ${within('time')} AND ${mine} ORDER BY id DESC LIMIT 1000`,from,to,who,who),
  signs:self.rows(`SELECT * FROM signs WHERE ${within('last')}${r.mine===true?'':' AND own = 0'}${NOISE} ORDER BY last DESC, id DESC LIMIT 200`,from,to),
  devices:self.rows('SELECT id,agent,name,made,key = ? AS this FROM mine ORDER BY id',digest(caller.own||''))};
}
/** For the bell of an administrator: the signs of copying since they last opened the log. */
export function signs(self:Request):Json{
 self.admin();const seen=Number(self.row("SELECT value FROM prefs WHERE user = ? AND key = 'signs'",self.user!.id)?.value||0),fresh=self.rows('SELECT id,last,what,ip,name,count FROM signs WHERE last > ? AND own = 0'+NOISE+' ORDER BY last DESC, id DESC',seen);return {unread:fresh.length,signs:fresh.slice(0,3)};
}
export function signsSeen(self:Request):Json{self.admin();self.keepPref('signs',String(self.now));return {}}
export const isHere=(host:string)=>/^(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(host);
/** Where a request comes from. From outside, the service that carries the pages names the address; nobody else can reach this computer. */
export function callerOf(headers:Headers,here:boolean):Caller{const ip=headers.get(CLOUD?'x-real-ip':'cf-connecting-ip')||'';return {ip:here?'127.0.0.1':/^[0-9a-fA-F:.]{2,45}$/.test(ip)?ip:'Unknown',agent:headers.get('user-agent')||'',own:OWN.exec(headers.get('cookie')||'')?.[1]||''}}
