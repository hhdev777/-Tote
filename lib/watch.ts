// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The user log: who came from where, how long they had the app open, what they did, and signs that someone copies the app.
import {createHash,randomBytes} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import watch from './watch.json';
import networks from './networks.json';
import type {Request} from './store';

type Json=Record<string,any>;
const OWNER='(SELECT username FROM users ORDER BY id LIMIT 1)';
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
const TOOLS=new RegExp(watch.tools,'i'),ROBOT=new RegExp(watch.robot),SOURCE=new RegExp(watch.source,'i'),DID=watch.did as Json,TOLD=watch.told as Json,SIGNS=watch.signs as Json;
export const TABLES=`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, session TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL, seconds INTEGER NOT NULL, minute INTEGER NOT NULL, hits INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS visits_session ON visits (session);
 CREATE TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL, ip TEXT NOT NULL, did TEXT NOT NULL, thing TEXT NOT NULL, detail TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS acts_time ON acts (time);
 CREATE TABLE IF NOT EXISTS signs (id INTEGER PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, what TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, count INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS mine (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, agent TEXT NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL);`;
/** Which visits are the owner's own, and which visit each thing was done in. Older databases get the columns the first time. */
export function upgrade(db:DatabaseSync){
 const has=(table:string,column:string)=>!!db.prepare('SELECT 1 AS n FROM pragma_table_info(?) WHERE name = ?').get(table,column),kept=()=>has('acts','visit'),timed=()=>has('visits','still');if(kept()&&timed())return;
 db.exec('BEGIN IMMEDIATE');
 try{if(!kept())db.exec('ALTER TABLE visits ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE signs ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE acts ADD COLUMN own INTEGER NOT NULL DEFAULT 0; ALTER TABLE acts ADD COLUMN visit INTEGER NOT NULL DEFAULT 0; CREATE INDEX acts_visit ON acts (visit)');
  if(!timed()){
   db.exec('ALTER TABLE visits ADD COLUMN idle INTEGER NOT NULL DEFAULT 0; ALTER TABLE visits ADD COLUMN still INTEGER NOT NULL DEFAULT 0; ALTER TABLE mine ADD COLUMN auto INTEGER NOT NULL DEFAULT 0');
   // What was kept before is sorted too: the visits of Claude, and those of the owner's own login. A sign-in that was refused stays where it is
   const claude=(db.prepare('SELECT id,agent FROM visits').all() as Json[]).filter(row=>ROBOT.test(row.agent)),visit=db.prepare('UPDATE visits SET own = 2 WHERE id = ?'),acts=db.prepare('UPDATE acts SET own = 2 WHERE visit = ?');for(const row of claude){visit.run(row.id);acts.run(row.id)}
   db.exec(`UPDATE visits SET own = 1 WHERE own = 0 AND username = ${OWNER}; UPDATE acts SET own = 1 WHERE own = 0 AND visit <> -1 AND username = ${OWNER}`);
  }db.exec('COMMIT')}catch(error){db.exec('ROLLBACK');throw error}
}
const digest=(key:string)=>createHash('sha256').update(key).digest('hex');
/** Whether the owner marked this device themselves. Only then is it let in over a VPN and left out of the signs of copying: a name that a browser gives itself, or someone with the owner's password, gets neither. */
export const marked=(self:Request,caller:Caller)=>caller.own&&self.row('SELECT 1 AS n FROM mine WHERE key = ? AND auto = 0',digest(caller.own))?1:0;
/** Whose a request is: 2 Claude working for the owner, 1 the owner (their login, or a browser they signed in on with it), 0 everyone else. */
export const own=(self:Request,caller:Caller)=>ROBOT.test(caller.agent)?2:self.user&&self.owner()||caller.own&&self.row('SELECT 1 AS n FROM mine WHERE key = ?',digest(caller.own))?1:0;
/** Gives a browser the mark by which it is known again. */
function remember(self:Request,caller:Caller,auto:number){
 self.set('DELETE FROM mine WHERE id NOT IN (SELECT id FROM mine ORDER BY auto, id DESC LIMIT 19)');caller.own=self.ownKey=randomBytes(32).toString('hex');
 self.set('INSERT INTO mine (key,agent,name,made,auto) VALUES (?, ?, ?, ?, ?)',digest(self.ownKey),caller.agent.slice(0,200),self.user!.name,self.now,auto);
}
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
 if(who&&self.row('SELECT 1 AS n FROM acts WHERE username = ? AND did = ? AND ip = ? AND time > ?',username,did,caller.ip,self.now-3600))return; // Once an hour is enough to know, and nobody fills the log from outside
 const visit=who?-1:self.row('SELECT id FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1',self.session,caller.ip)?.id||0;
 self.set('INSERT INTO acts (time,username,name,ip,did,thing,detail,own,visit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',self.now,username,name,caller.ip,did,thing,detail,own(self,caller),visit);
 if(who)self.set('DELETE FROM acts WHERE visit = -1 AND id NOT IN (SELECT id FROM acts WHERE visit = -1 ORDER BY id DESC LIMIT 2000)');
}
/** Keeps one line an hour for the same thing from the same place, with how often. */
export function sign(self:Request,caller:Caller,what:string,detail:string){
 if(HOSTING&&what===UNKNOWN&&detail.startsWith(HOSTING)&&detail.endsWith('.vercel.app'))return;
 const name=self.user?.name||'',mine=marked(self,caller),same=self.row('SELECT id FROM signs WHERE what = ? AND ip = ? AND name = ? AND own = ? AND first > ?',what,caller.ip,name,mine,self.now-3600);
 if(same)self.set('UPDATE signs SET last = ?, detail = ?, count = count + 1 WHERE id = ?',self.now,detail.slice(0,200),same.id);
 else if(self.row('SELECT COUNT(*) AS n FROM signs')!.n<MOST)self.set('INSERT INTO signs (first,last,what,ip,agent,name,detail,count,own) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',self.now,self.now,what,caller.ip,caller.agent.slice(0,200),name,detail.slice(0,200),mine);
}
/** After each request that went well: the time spent, and what was done. */
export function watched(self:Request,r:Json,body:Json,session:string,caller:Caller){
 self.session=session;const action=String(r.action),user=self.user!;
 if((action==='boot'||action.startsWith('signin'))&&self.owner()&&!ROBOT.test(caller.agent)&&!(caller.own&&self.row('SELECT 1 AS n FROM mine WHERE key = ?',digest(caller.own))))remember(self,caller,1);
 const last=self.row('SELECT * FROM visits WHERE session = ? AND ip = ? ORDER BY id DESC LIMIT 1',session,caller.ip),minute=Math.floor(self.now/60);
 if(last&&self.now-last.last<NEW){
  // The open page asks for news every 20 seconds. A longer silence is a closed or hidden page, and does not count
  const gap=self.now-last.last,still=r.idle===true,hits=last.minute===minute?last.hits+1:1;
  self.set('UPDATE visits SET last = ?, seconds = seconds + ?, idle = idle + ?, still = ?, minute = ?, hits = ? WHERE id = ?',self.now,still||gap>SAME?0:gap,still&&gap<=SAME?gap:0,still?1:0,minute,hits,last.id);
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
 self.onlyOwner();if(r.stop!==undefined){self.set('DELETE FROM mine WHERE id = ?',Number(r.stop)||0);return {moved:0}}
 if(!marked(self,caller)&&!(caller.own&&self.row('UPDATE mine SET auto = 0 WHERE key = ? RETURNING id',digest(caller.own))))remember(self,caller,0);
 const before=self.rows('SELECT * FROM visits WHERE own = 0 AND ip = ? AND agent = ?',caller.ip,caller.agent.slice(0,200));for(const visit of before)whose(self,visit,1);self.set('UPDATE signs SET own = 1 WHERE ip = ? AND agent = ?',caller.ip,caller.agent.slice(0,200));return {moved:before.length};
}
export function setVisit(self:Request,r:Json):Json{self.onlyOwner();const visit=self.row('SELECT * FROM visits WHERE id = ?',Number(r.visit)||0);if(visit)whose(self,visit,r.own===true?1:0);return {}}
export function log(self:Request,r:Json,caller:Caller):Json{
 self.onlyOwner();const day=(value:unknown,other:string)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:other,from=day(r.from,'0000-01-01'),to=day(r.to,'9999-12-31'),who=text(r.user),whose=r.whose===1||r.whose===2?r.whose:0;
 const within=(column:string)=>`date(${column},'unixepoch','localtime') BETWEEN ? AND ?`,mine="(? = '' OR username = ?)"+(r.mine===true?'':` AND own = ${whose}`),visit=Number(r.visit)||0;
 return {people:self.rows(`SELECT username, name, COUNT(*) AS visits, SUM(seconds) AS seconds, SUM(idle) AS idle, COUNT(DISTINCT date(started,'unixepoch','localtime')) AS days, MAX(last) AS last, COUNT(DISTINCT ip) AS places FROM visits WHERE ${within('started')} AND ${mine} GROUP BY username ORDER BY seconds DESC, username`,from,to,who,who),
  visits:self.rows(`SELECT id,username,name,ip,agent,started,last,seconds,idle,still,own,(SELECT a.did FROM acts a WHERE ${OF} AND a.did IN ('Signed in','Signed in with a link') ORDER BY a.id LIMIT 1) AS way,(SELECT count(*) FROM acts a WHERE ${OF}) AS steps FROM visits v WHERE ${within('started')} AND ${mine} ORDER BY id DESC LIMIT 500`,from,to,who,who),
  acts:visit?self.rows(`SELECT a.id,a.time,a.username,a.name,a.ip,a.did,a.thing,a.detail FROM acts a, visits v WHERE v.id = ? AND ${OF} ORDER BY a.id LIMIT 1000`,visit):self.rows(`SELECT id,time,username,name,ip,did,thing,detail FROM acts WHERE ${within('time')} AND ${mine} ORDER BY id DESC LIMIT 1000`,from,to,who,who),
  // How each one uses the app: day by day, the screens they open most, and when they were last in it, whatever the days asked for
  daily:self.rows(`SELECT username, date(started,'unixepoch','localtime') AS day, SUM(seconds) AS seconds, SUM(idle) AS idle FROM visits WHERE ${within('started')} AND ${mine} GROUP BY username, day ORDER BY day, username`,from,to,who,who),
  screens:self.rows(`SELECT username, detail, COUNT(*) AS times FROM acts WHERE did = ? AND ${within('time')} AND ${mine} GROUP BY username, detail ORDER BY times DESC, detail, username`,TOLD.screen,from,to,who,who),
  seen:self.rows(`SELECT username, MAX(last) AS last, still FROM visits WHERE ${mine} GROUP BY username ORDER BY username`,who,who),now:self.now,
  counts:self.rows(`SELECT own, COUNT(*) AS visits FROM visits WHERE ${within('started')} AND (? = '' OR username = ?) GROUP BY own ORDER BY own`,from,to,who,who),
  signs:self.rows(`SELECT * FROM signs WHERE ${within('last')}${r.mine===true?'':' AND own = 0'}${NOISE} ORDER BY last DESC, id DESC LIMIT 200`,from,to),
  devices:self.rows('SELECT id,agent,name,made,auto,key = ? AS this FROM mine ORDER BY id',digest(caller.own||''))};
}
/** For the bell of the owner: the signs of copying since they last opened the log. */
export function signs(self:Request):Json{
 self.onlyOwner();const seen=Number(self.row("SELECT value FROM prefs WHERE user = ? AND key = 'signs'",self.user!.id)?.value||0),fresh=self.rows('SELECT id,last,what,ip,name,count FROM signs WHERE last > ? AND own = 0'+NOISE+' ORDER BY last DESC, id DESC',seen);return {unread:fresh.length,signs:fresh.slice(0,3)};
}
export function signsSeen(self:Request):Json{self.onlyOwner();self.keepPref('signs',String(self.now));return {}}
/** Where a request comes from, for counting: with the longer kind of address, one line gets very many of them that begin alike. */
export function placeOf(ip:string):string{if(!ip.includes(':'))return ip;const [left,right]=ip.toLowerCase().split('::'),first=left?left.split(':'):[],last=right?right.split(':'):[];return [...first,...Array(Math.max(0,8-first.length-last.length)).fill('0'),...last].slice(0,4).map(part=>part.replace(/^0+(?=.)/,'')).join(':')}
/** How often each place did something strange this minute. After 60 times it is known well enough, and costs no more work. */
const strange=new Map<string,[number,number]>();
export function flood(ip:string):boolean{const place=placeOf(ip),minute=Math.floor(Date.now()/60000),[at,times]=strange.get(place)||[0,0];if(strange.size>5000)strange.clear();strange.set(place,at===minute?[at,times+1]:[minute,1]);return at===minute&&times>=60}
/** Tote with an address of its own on the internet answers only there: anyone can write another name on a request. */
/** A VPN or datacenter network a sign-in is turned away from (scripts/networks.mjs built the list; TOTE_VPN_TEST adds ranges for the checks). */
const networkRanges=(()=>{
 const four:[number,number][]=[],six:[bigint,bigint][]=[];
 for(let i=0;i<networks.v4.length;i+=2)four.push([networks.v4[i],networks.v4[i+1]]);
 for(let i=0;i<networks.v6.length;i+=2)six.push([BigInt(networks.v6[i]),BigInt(networks.v6[i+1])]);
 for(const block of (process.env.TOTE_VPN_TEST||'').split(',').map(one=>one.trim()).filter(Boolean)){const got=blockRange(block);if(!got)continue;if(got[0]===4)four.push([Number(got[1]),Number(got[2])]);else six.push([got[1],got[2]])}
 four.sort((a,b)=>a[0]-b[0]);six.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);return {four,six};
})();
/** An address as a whole number, with its family (4 or 6), or null. */
function addressNumber(ip:string):[4|6,bigint]|null{
 if(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){const parts=ip.split('.').map(Number);if(parts.some(n=>n>255))return null;return [4,BigInt(parts[0]*2**24+parts[1]*2**16+parts[2]*256+parts[3])]}
 if(ip.includes(':')){const half=ip.split('::');if(half.length>2)return null;const head=half[0]?half[0].split(':'):[],tail=half[1]!==undefined?(half[1]?half[1].split(':'):[]):null;const full=tail===null?head:[...head,...Array(8-head.length-tail.length).fill('0'),...tail];if(full.length!==8||full.some(p=>!/^[0-9a-fA-F]{1,4}$/.test(p)))return null;let n=BigInt(0);const step=BigInt(65536);for(const p of full)n=n*step+BigInt(parseInt(p,16));return [6,n]}
 return null;
}
function blockRange(block:string):[4|6,bigint,bigint]|null{const [ip,bits]=block.split('/');const got=addressNumber(ip);if(!got||bits===undefined)return null;const width=BigInt(got[0]===4?32:128),b=BigInt(bits);if(b<BigInt(0)||b>width)return null;const size=BigInt(2)**(width-b),start=got[1]-got[1]%size;return [got[0],start,start+size-BigInt(1)]}
/** Whether an address belongs to a VPN or datacenter network. Local and private addresses never do. */
export function datacenter(ip:string):boolean{
 const got=addressNumber(ip);if(!got)return false;const [family,n]=got;
 if(family===4){const value=Number(n),{four}=networkRanges;let lo=0,hi=four.length-1,at=-1;while(lo<=hi){const mid=(lo+hi)>>1;if(four[mid][0]<=value){at=mid;lo=mid+1}else hi=mid-1}return at>=0&&value<=four[at][1]}
 const {six}=networkRanges;let lo=0,hi=six.length-1,at=-1;while(lo<=hi){const mid=(lo+hi)>>1;if(six[mid][0]<=n){at=mid;lo=mid+1}else hi=mid-1}return at>=0&&n<=six[at][1];
}
export const isHere=(host:string)=>!process.env.TOTE_ADDRESS&&!process.env.VERCEL&&/^(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(host);
/** Where a request comes from. From outside, the service that carries the pages names the address; nobody else can reach this computer. */
export function callerOf(headers:Headers,here:boolean):Caller{const ip=headers.get(CLOUD?'x-real-ip':'cf-connecting-ip')||'';return {ip:here?'127.0.0.1':/^[0-9a-fA-F:.]{2,45}$/.test(ip)?ip:'Unknown',agent:headers.get('user-agent')||'',own:OWN.exec(headers.get('cookie')||'')?.[1]||''}}
