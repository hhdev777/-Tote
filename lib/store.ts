// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The whole business logic: company, people, permissions, customers, products and the sales documents.
// port/store.py is the same code in Python, on the same database file: change both together (scripts/check-flow.mjs compares them).
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {chmodSync,existsSync,mkdirSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import access from './permissions.json';
import flow from './kinds.json';
import lists from './lists.json';
import profile from './profile.json';
import {REPORTS} from './reports';
import {alone,BANK} from './bank';
import {QUERIES,TABLES as ASKED} from './queries';
import {FIGURES,whereabouts} from './figures';
import {isColor,nextColor} from './colors';
import {addDevice,byDevice,change,choose,gather,OWN,PAST,removeDevice,settings,TABLES as NOTICED,test,tick} from './notices';
import {CLOUD,act,datacenter,flood,log,marked,mine,NOBODY_THERE,placeOf,setVisit,sign,signs,signsSeen,TABLES as WATCHED,told,upgrade,watched,type Caller} from './watch';
import watching from './watch.json';

type Json=Record<string,any>;
type User={id:number;username:string;name:string;role:string;permissions:string[];sites:string[];active:boolean};
export type Reply={status:number;body:Json;/** A new session token, or '' to sign out. */token?:string;/** Whether something waits to be sent (lib/push.ts). */leaves?:boolean;/** What marks this device as one of the owner's. */ownKey?:string};

export const ADMIN='Administrator';
export const SESSION_SECONDS=12*60*60;
/** For someone who ticks Remember me. The number of days is this app's own choice. */
export const REMEMBER_SECONDS=30*24*60*60;
/** Wrong passwords before Tote stops listening: for one login from one place (5 minutes), from one place for any login (10 minutes), for one
 login from anywhere (an hour), and altogether (10 minutes). The last two do not hold back a place this login was used from before. */
const TRIES=5,LOCK_SECONDS=5*60,FROM_ONE=30,FOR_ONE=50,ALTOGETHER=200;
const PERMISSIONS=access.functions.flatMap(f=>f.actions.map(a=>`${f.key}.${a}`));
const ROLES=Object.keys(access.roles);
const COUNTRIES=new Set(lists.countries.map(c=>c[0])),CURRENCIES=new Set(lists.currencies.map(c=>c[0]));
const CODE=/^[A-Z0-9][A-Z0-9_-]{0,19}$/,USERNAME=/^[a-z0-9][a-z0-9._-]{2,31}$/,ACCOUNT=/^[A-Z0-9]{1,20}$/;
const NUMBER=/^-?[0-9]{1,15}(\.[0-9]{1,8})?$/;
const {kinds,sides,accounts:ACCOUNTS,types:TYPES}=flow as unknown as {kinds:Record<string,{key:string;title:string;side:string;role:string;example:string;later?:boolean}>;sides:Record<string,Json>;accounts:Record<string,string>;types:Record<string,string>};
const PREFIXES:[string,string][]=[...Object.entries(kinds).map(([key,kind]):[string,string]=>[key,kind.title]),['entry','Journal entry']];
const TABLES:Record<string,string>={customers:'Customer',suppliers:'Supplier',products:'Product',taxes:'Tax',rules:'Tax determination',accounts:'Account',categories:'Category',brands:'Brand',currencies:'Currency',sites:'Branch',terms:'Payment term',prices:'Price list'};
const OPENED=['Bank transfer','In the cash account'];
const CREDITS=['Free','Controlled','Blocked'],KEPT=['Asset','Liability','Equity','Income','Expense'];
/** Tables that share a permission. */
/** Kept with a colour of its own. A region is what its branches say, so its colour is on each of them. */
const COLORED:Record<string,(row:Json)=>string>={sites:row=>row.region||'',categories:row=>row.code,brands:row=>row.code};
const HOLDERS:Record<string,string>={rules:'taxes',categories:'products',brands:'products',terms:'credit'};
const SHORT=/^[A-Z0-9]{1,5}$/,GROUPS=profile.groups;
/** How money is received or paid. Cash goes through the cash register of the person who takes it. */
export const METHODS=['Cash','Bank transfer','Card','POS1','POS2','POS3','Cheque'];
/** What a person's own choices on a screen may take. */
const LONG=4000,PREFS:Record<string,number>={ceo:LONG,sites:LONG,home:LONG,dash:LONG,rail:LONG,cards:LONG,pins:LONG,tone:20,map:LONG,exec:LONG,learn:LONG,marks:20000,board:20000,memos:20000,ledger:20000,lists:20000}; // What people set up for themselves, and how long it may be
export const LISTED=500;
/** Lines on one stock count or price list. */
const COUNTED=2000;

export class Refused extends Error{constructor(message:string,public status=400){super(message)}}
export const no=(message:string,status=400):never=>{throw new Refused(message,status)};

export const databasePath=()=>process.env.TOTE_DB||join(homedir(),'Library/Application Support/tote/tote.sqlite');
/** The address Tote is open at for other places, while scripts/share.mjs runs. Otherwise it answers on this computer only. */
export function outside():string{if(CLOUD)return process.env.TOTE_ADDRESS||`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;try{const found=readFileSync(join(dirname(databasePath()),'address.txt'),'utf8').trim();return /^https:\/\/[a-z0-9.-]{4,200}$/.test(found)?found:''}catch{return ''}}

// Amounts are whole ten-thousandths, rounded half away from zero.
export const UNIT=BigInt(10000),ZERO=BigInt(0),TWO=BigInt(2),HUNDRED=BigInt(100)*UNIT;
export const divide=(top:bigint,bottom:bigint)=>{const size=top<ZERO?-top:top,result=(size*TWO+bottom)/(TWO*bottom);return top<ZERO?-result:result};
export function money(value:unknown,name:string):bigint{
 if(typeof value!=='string'||!NUMBER.test(value))return no(`${name} must be a number`);
 const [whole,part='']=value.replace('-','').split('.'),scale=BigInt(10)**BigInt(part.length),size=divide((BigInt(whole)*scale+BigInt(part||'0'))*UNIT,scale);
 return value.startsWith('-')?-size:size;
}
export const text=(amount:bigint)=>{const size=amount<ZERO?-amount:amount;return `${amount<ZERO?'-':''}${size/UNIT}.${String(size%UNIT).padStart(4,'0')}`};
export const saved=(value:string)=>money(value||'0','Amount');

export function words(value:unknown,name:string,max:number,required=false):string{
 if(value===undefined||value===null)value='';
 if(typeof value!=='string')return no(`${name} must be text`);
 const clean=value.trim();
 if(required&&!clean)no(`${name} is required`);
 if([...clean].length>max)no(`${name} can have at most ${max} characters`);
 return clean;
}
/** A phone number: 10 digits. The 0 in front is not kept, and spaces, dots, dashes and brackets are not either. */
export const phone=(value:unknown,name='Phone')=>{const given=words(value,name,40),clean=given.replace(/[ ().-]/g,'').replace(/^0/,'');if(given&&!/^[1-9][0-9]{9}$/.test(clean))no(`${name} must have 10 digits, without the 0 in front, such as 9099000000`);return clean};
export const mail=(value:unknown)=>{const clean=words(value,'Email',120);if(clean&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))no('Email is not valid');return clean};
function code(value:unknown,name:string):string{const clean=words(value,name,20,true).toUpperCase();if(!CODE.test(clean))no(`${name} can have letters, digits, - and _ only`);return clean}
const object=(value:unknown,name:string):Json=>value&&typeof value==='object'&&!Array.isArray(value)?value as Json:no(`${name} is missing`);
const flag=(value:unknown)=>value===true;
export function count(value:unknown,name:string,low:number,high:number):number{
 const clean=typeof value==='string'?value.trim():Number.isInteger(value)?String(value):'';
 if(!/^[0-9]{1,9}$/.test(clean)||Number(clean)<low||Number(clean)>high)no(`${name} must be a whole number from ${low} to ${high}`);return Number(clean);
}
export const marks=(values:unknown[])=>values.map(()=>'?').join(',')||'NULL';

const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
const COST={N:32768,r:8,p:3,maxmem:64*1024*1024};
export function hashPassword(password:string,salt=randomBytes(16)):string{return `scrypt$${salt.toString('hex')}$${scryptSync(Buffer.from(password.normalize('NFC')),salt,32,COST).toString('hex')}`}
function matches(password:string,stored:string):boolean{const [,salt,wanted]=stored.split('$');return timingSafeEqual(scryptSync(Buffer.from(password.normalize('NFC')),Buffer.from(salt,'hex'),32,COST),Buffer.from(wanted,'hex'))}
const NOBODY=`scrypt$${'0'.repeat(32)}$${'0'.repeat(64)}`; // Checked for an unknown name, so it takes as long as a known one
function newPassword(value:unknown):string{
 if(typeof value!=='string'||[...value].length<10)return no('The password needs at least 10 characters');
 if([...value].length>200)no('The password can have at most 200 characters');
 return hashPassword(value);
}

function logoOf(value:unknown):string{
 if(value===undefined||value===null||value==='')return '';
 const found=typeof value==='string'&&value.length<=420000?/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value):null;
 if(!found)return no('The logo must be a PNG, JPEG or WebP picture of at most 300 KB');
 const bytes=Buffer.from(found[2],'base64'),head=bytes.toString('latin1',0,12);
 const right=found[1]==='png'?head.startsWith('\x89PNG\r\n\x1a\n'):found[1]==='jpeg'?head.startsWith('\xff\xd8\xff'):head.startsWith('RIFF')&&head.slice(8)==='WEBP';
 if(!right||bytes.length>300*1024)no('The logo must be a PNG, JPEG or WebP picture of at most 300 KB');
 return value as string;
}
/** How the app sends email. The password is never kept here: it is read from TOTE_MAIL_PASSWORD. */
function mailOf(given:Json):Json{
 const on=flag(given.on),host=words(given.host,'Mail server',200,on),from=mail(given.from),copy=words(given.copy,'Send to',500).split(/[\s,;]+/).filter(Boolean).map(mail),customers=flag(given.customers),people=flag(given.people),security=given.security||'STARTTLS';
 if(host&&!/^[A-Za-z0-9.-]+$/.test(host))no('Mail server is not valid');if(!['STARTTLS','TLS','None'].includes(security))no('Choose how the mail server is secured');
 if(on&&!from)no('Enter the email address the emails come from');if(on&&!copy.length&&!customers&&!people)no('Choose who gets the emails');if(copy.length>10)no('Enter at most 10 addresses');
 return {on,host,port:count(given.port||'587','Mail port',1,65535),security,user:words(given.user,'Mail user',200),from,copy:copy.join(', '),customers,people};
}
function companyOf(given:Json):Json{
 const country=words(given.country,'Country',2,true),currency=words(given.currency,'Currency',3,true),start=words(given.fiscalYearStart,'Fiscal year start',5,true);
 if(!COUNTRIES.has(country))no('Choose a country from the list');
 if(!CURRENCIES.has(currency))no('Choose a currency from the list');
 const [day,month]=/^[0-9]{2}\/[0-9]{2}$/.test(start)?start.split('/').map(Number):[0,0];
 if(month<1||month>12||day<1||day>[31,28,31,30,31,30,31,31,30,31,30,31][month-1])no('Fiscal year start must be a day and month, such as DD/MM');
 const site=words(given.site,'Site code',5,true).toUpperCase();if(!/^[A-Z0-9]{1,5}$/.test(site))no('Site code can have 1 to 5 letters or digits');
 const prefixes:Json={},from=object(given.prefixes,'Number prefixes');
 for(const [key,name] of PREFIXES){const prefix=words(from[key]||(kinds[key]?.later?kinds[key].example:undefined),`${name} prefix`,5,true).toUpperCase();if(!/^[A-Z0-9]{1,5}$/.test(prefix))no(`${name} prefix can have 1 to 5 letters or digits`);prefixes[key]=prefix}
 if(new Set(Object.values(prefixes)).size!==PREFIXES.length)no('Every number prefix must be different');
 const account=(value:unknown,name:string)=>{const clean=words(value,name,20).toUpperCase();if(clean&&!ACCOUNT.test(clean))no(`${name} can have letters and digits only`);return clean};
 return {name:words(given.name,'Company name',80,true),legalName:words(given.legalName,'Legal name',120,true),logo:logoOf(given.logo),
  address:words(given.address,'Address',300),phone:phone(given.phone),email:mail(given.email),registrationNumber:words(given.registrationNumber,'Registration number',40),
  taxNumber:words(given.taxNumber,'Tax number',40),website:words(given.website,'Website',120),installPhone:phone(given.installPhone,'Phone for installation'),deliveryPhone:phone(given.deliveryPhone,'Phone for delivery'),supportPhone:phone(given.supportPhone,'Phone for complaints'),invoiceTerms:given.invoiceTerms===undefined?profile.invoiceTerms:words(given.invoiceTerms,'Text at the foot of invoices',1000),
  country,currency,fiscalYearStart:start,site,headOffice:words(given.headOffice,'Head office',5).toUpperCase(),siteName:words(given.siteName,'Site name',80,true),prefixes,posting:given.posting===BY_HAND?BY_HAND:AT_ONCE,expiryDays:count(given.expiryDays||'90','Days of warning before expiry',1,3650),
  ...Object.fromEntries(Object.entries(ACCOUNTS).map(([key,name])=>[key,account(given[key],name)])),mail:mailOf(object(given.mail||{},'Email'))};
}
/** What is saved is changed and deleted only by those who manage a branch, whatever else a person was given. */
export const allowed=(role:string,permission:string)=>{const [key,action]=permission.split('.'),{roles,actions,except}=access.managers;return roles.includes(role)||!actions.includes(action)||except.includes(key)};
function permissionsOf(role:string,given:unknown):string[]{
 if(role===ADMIN)return [];
 if(!Array.isArray(given)||given.some(p=>!PERMISSIONS.includes(p)))return no('Unknown permission');
 const wanted=new Set<string>(given);for(const p of given)if(p!=='invoices.create')wanted.add(p.split('.')[0]+'.view'); // What someone may make they may also see. Of invoices only their own, as with all of them come the sales figures
 return PERMISSIONS.filter(p=>wanted.has(p)&&allowed(role,p));
}

/** What the documents leave behind. The rest is set up once: products, customers, prices, users. */
const CLEARED=['documents','movements','stock','costs','sales','entries','events','changes','counters','counting','periods','mails','queries',...PAST];
export class Store{
 constructor(private path=databasePath()){}

 /** Carry out one request. Everything it changes is kept, or nothing. */
 handle(request:unknown,token='',caller:Caller=NOBODY_THERE):Reply{return this.within(self=>self.run(object(request,'Request'),token,caller),(self,error)=>{if(self.guessed)self.miss(self.guessed,LOCK_SECONDS,true);if(error.status===403&&self.user&&!self.looks)act(self,caller,'Was refused','',String((request as Json).action).slice(0,100))})}
 /** A sign that someone copies the app, before anyone signed in. */
 strange(caller:Caller,what:string,detail:string){if(flood(caller.ip))return;if(existsSync(this.path))this.within(self=>{if(self.company)sign(self,caller,what,detail);return {status:200,body:{}}})}
 /** Work of the app itself, for nobody in particular. Nothing happens before there is a company. */
 quiet(work:(self:Request)=>void){if(existsSync(this.path))this.within(self=>{if(self.company)work(self);return {status:200,body:{}}})}
 /** What the clock brings. Tells whether anything waits to be sent. */
 clock():boolean{let waits=false;this.quiet(self=>{tick(self);gather(self);waits=self.leaves||!!self.row("SELECT 1 AS n FROM outbox WHERE state = 'Waiting' LIMIT 1")});return waits}
 private within(work:(self:Request)=>Reply,refused:(self:Request,error:Refused)=>void=()=>{}):Reply{
  mkdirSync(dirname(this.path),{recursive:true,mode:0o700});const db=new DatabaseSync(this.path);
  try{
   db.exec(`PRAGMA busy_timeout=10000; PRAGMA journal_mode=${CLOUD?'DELETE':'WAL'};
    CREATE TABLE IF NOT EXISTS company (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, permissions TEXT NOT NULL, sites TEXT NOT NULL, active INTEGER NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS links (user INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, made INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS failures (username TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
    ${Object.keys(TABLES).map(name=>`CREATE TABLE IF NOT EXISTS ${name} (code TEXT PRIMARY KEY, payload TEXT NOT NULL);`).join(' ')}
    CREATE TABLE IF NOT EXISTS movements (id INTEGER PRIMARY KEY, date TEXT NOT NULL, product TEXT NOT NULL, quantity TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL, type TEXT NOT NULL, document TEXT NOT NULL, line INTEGER NOT NULL, party TEXT NOT NULL, user TEXT NOT NULL, site TEXT NOT NULL, lot TEXT NOT NULL, expiry TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS stock (product TEXT NOT NULL, site TEXT NOT NULL, lot TEXT NOT NULL, expiry TEXT NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY (product, site, lot));
    CREATE TABLE IF NOT EXISTS costs (product TEXT NOT NULL, site TEXT NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY (product, site));
    CREATE TABLE IF NOT EXISTS sales (number TEXT NOT NULL, line INTEGER NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, site TEXT NOT NULL, product TEXT NOT NULL, customer TEXT NOT NULL, quantity INTEGER NOT NULL, net INTEGER NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY (number, line));
    CREATE INDEX IF NOT EXISTS sales_date ON sales (date);
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, date TEXT NOT NULL, site TEXT NOT NULL, type TEXT NOT NULL, kind TEXT NOT NULL, number TEXT NOT NULL, party TEXT NOT NULL, amount TEXT NOT NULL, currency TEXT NOT NULL, user TEXT NOT NULL, person TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS changes (event INTEGER PRIMARY KEY, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS prefs (user INTEGER NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user, key));
    CREATE TABLE IF NOT EXISTS counters (kind TEXT PRIMARY KEY, next INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS counting (product TEXT NOT NULL, site TEXT NOT NULL, number TEXT NOT NULL, PRIMARY KEY (product, site));
    CREATE TABLE IF NOT EXISTS periods (until TEXT PRIMARY KEY, start TEXT NOT NULL, user TEXT NOT NULL, date TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, customer TEXT NOT NULL, site TEXT NOT NULL, date TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mails (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, site TEXT NOT NULL, number TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL, changed INTEGER NOT NULL, error TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, number TEXT NOT NULL, line INTEGER NOT NULL, date TEXT NOT NULL, account TEXT NOT NULL, customer TEXT NOT NULL, debit TEXT NOT NULL, credit TEXT NOT NULL, currency TEXT NOT NULL, description TEXT NOT NULL, source TEXT NOT NULL, site TEXT NOT NULL, UNIQUE (number, line));
    ${ASKED};
    ${WATCHED}
    ${NOTICED}`);
   upgrade(db);
   db.exec('BEGIN IMMEDIATE');
   const self=new Request(db,Math.floor(Date.now()/1000),this.path);
   try{const reply=work(self);db.exec(self.looks?'ROLLBACK':'COMMIT');return reply}
   catch(error){db.exec('ROLLBACK');if(error instanceof Refused){refused(self,error);return {status:error.status,body:{error:error.message}}}throw error}
  }finally{db.close()}
 }
}

export class Request{
 company:Json|null;user:User|null=null;/** Something was left for the phone or email of someone. */leaves=false;/** The digest of the session, for the user log. */session='';/** Given to a device that becomes one of the owner's. */ownKey='';/** An administrator looks at someone's account: nothing is kept, not even in the user log. */looks=false;/** Whose wrong password is to be counted, although nothing else of the request is kept. */guessed='';
 constructor(private db:DatabaseSync,readonly now:number,private path:string){const company=this.stored('SELECT payload FROM company');this.company=company&&{cashAccount:'',posAccount:'',website:'',installPhone:'',deliveryPhone:'',supportPhone:'',invoiceTerms:profile.invoiceTerms,...company}}
 row(sql:string,...values:any[]):Json|undefined{return this.db.prepare(sql).get(...values) as Json|undefined}
 rows(sql:string,...values:any[]):Json[]{return this.db.prepare(sql).all(...values) as Json[]}
 /** Rows whose whole numbers are amounts, too long for an ordinary number. */
 big(sql:string,...values:any[]):Json[]{const found=this.db.prepare(sql);found.setReadBigInts(true);return found.all(...values) as Json[]}
 set(sql:string,...values:any[]){return this.db.prepare(sql).run(...values)}
 private stored(sql:string,...values:any[]):Json|null{const found=this.row(sql,...values);return found?JSON.parse(found.payload):null}

 /** Whether this was got wrong too often. */
 held(key:string,limit:number):boolean{const found=this.row('SELECT count,until FROM failures WHERE username = ?',key);return !!found&&found.until>this.now&&found.count>=limit}
 /** Counts once more, for so many seconds from the first time, or from the last. A login is in small letters, so it is never one of these keys. */
 miss(key:string,seconds:number,last=false){
  this.set('DELETE FROM failures WHERE until <= ?',this.now);this.set(`INSERT INTO failures VALUES (?, 1, ?) ON CONFLICT(username) DO UPDATE SET count = count + 1${last?', until = excluded.until':''}`,key,this.now+seconds);
 }
 /** The own password, asked for again before something that matters. */
 private prove(given:unknown,wrong:string){
  const {id}=this.user!,key='PW '+id;if(this.held(key,TRIES))no('Too many wrong passwords. Try again in 5 minutes.',429);
  if(typeof given!=='string'||!matches(given.slice(0,1000),this.row('SELECT password FROM users WHERE id = ?',id)!.password)){this.guessed=key;no(wrong)}
 }
 run(r:Json,token:string,caller:Caller):Reply{
  this.session=token?digest(token):'';
  // Who is signed in already, and what a phone asks for its notifications, is turned away over a VPN like a sign-in. The session stays, for when it is off
  if(!['signin','signin.link','signout'].includes(r.action)){const device=r.action==='device.read'||r.action==='device.do';this.user=token?this.signedIn(token):null;const shut=(this.user||device)&&this.overVpn(caller,this.user?.username||'','Blocked Tote over a VPN');if(shut)return shut;this.user=null}
  if(r.as!==undefined)return this.look(r,token);const reply=this.answer(r,token,caller),action=r.action;
  if(reply.status!==200&&(action==='signin'||action==='signin.link')){
   const who=action==='signin'&&typeof r.username==='string'?this.row('SELECT username,name FROM users WHERE username = ?',r.username.trim().toLowerCase().slice(0,100)):undefined; // An unknown name is not kept: it may be a password typed in the wrong place
   if(reply.status!==429)act(this,caller,action==='signin'?'Sign-in refused':'Link refused','','',who?{username:who.username,name:who.name}:{username:'',name:'Unknown'});if(reply.status===429)sign(this,caller,'Guesses passwords',who?.username||'');
  }else if(reply.status===200&&this.user&&!(action==='clear'&&r.what==='all'))watched(this,r,reply.body,digest(reply.token||token),caller);
  if(reply.status===200&&this.company&&!(action==='clear'&&r.what==='all')){gather(this);if(action==='alerts')tick(this)}
  return {...reply,...(this.leaves?{leaves:true}:{}),...(this.ownKey?{ownKey:this.ownKey}:{})};
 }
 /** What this person sees, shown to an administrator. Only what reads is answered. */
 private look(r:Json,token:string):Reply{
  const action=String(r.action);this.user=token?this.signedIn(token):null;
  if(!this.company||!this.user)return action==='boot'?{status:200,body:this.boot()}:no('Sign in first',401);
  this.admin();const found=typeof r.as==='string'?this.row('SELECT * FROM users WHERE username = ?',r.as):undefined;
  if(!found)return no('This user does not exist',404);if(found.role===ADMIN)no('An administrator sees everything already');
  this.looks=true;this.user=person(found);const [table,verb]=action.split('.');
  if(action==='boot')return {status:200,body:{...this.boot(),looking:true}};
  if(watching.still.includes(action))return {status:200,body:{}};
  if(!watching.looks.includes(action)&&!(Object.hasOwn(TABLES,table)&&verb==='list'))no('You are only looking at this account. Nothing can be changed here.',403);
  return {status:200,body:this.work(action,r,token)};
 }
 private answer(r:Json,token:string,caller:Caller):Reply{
  const action=r.action;
  if(token)this.user=this.signedIn(token);
  if(action==='boot')return {status:200,body:this.boot()};
  if(action==='setup'){if(caller.ip!=='127.0.0.1')no('The company is created on the computer Tote runs on',403);return this.setup(r)}
  if(!this.company)return no('Create the company first',409);
  if(action==='signin')return this.signIn(r,caller);
  if(action==='signin.link')return this.byLink(r,caller);
  if(action==='signout'){this.set('DELETE FROM sessions WHERE token = ?',digest(token));return {status:200,body:{},token:''}}
  if(action==='device.read'||action==='device.do'){this.user=null;return {status:200,body:byDevice(this,r)}}
  if(!this.user)return no('Sign in first',401);
  if(action==='clear')return this.clear(r,caller);
  if(action==='log.note')return {status:200,body:told(this,r,caller)};
  if(action==='log.list')return {status:200,body:log(this,r,caller)};
  if(action==='log.mine')return {status:200,body:mine(this,r,caller)};
  return {status:200,body:this.work(String(action),r,token)};
 }
 private work(action:string,r:Json,token:string):Json{
  switch(action){
   case 'password.change':return this.changePassword(r,token);
   case 'company.get':this.admin();return {company:this.company};
   case 'accounts.renumber':return this.renumber(r);
   case 'company.save':this.admin();return this.saveCompany(object(r.company,'Company'));
   case 'users.list':this.admin();return {users:this.rows('SELECT * FROM users ORDER BY id').map(row=>({...person(row),...(this.owner(row.id)?{owner:true}:{})}))};
   case 'log.visit':return setVisit(this,r);
   case 'signs.list':return signs(this);
   case 'signs.seen':return signsSeen(this);
   case 'links.list':this.admin();return this.links();
   case 'links.make':this.admin();return this.makeLink(r);
   case 'links.stop':this.admin();if(this.owner(Number(r.user))&&!this.owner())no('This is the account of the developer of Tote. Only the developer can change it',403);this.stopLink(this.find(r.user).id!);return {};
   case 'users.save':this.admin();return this.saveUser(object(r.user,'User'),token);
   case 'documents.list':return this.list(r);
   case 'documents.printed':this.need('deliveries.create');return {document:this.printed(r.number)};
   case 'documents.history':return this.history(r);
   case 'documents.get':{this.seeing(r.kind);const document=this.load(r.number,r.kind);this.mineOnly(document);if(r.kind==='order')this.atTill(document);const shown=this.named(document);if(shown.lines)shown.lines=shown.lines.map((line:Json)=>({...line,base:this.record('products',line.product)?.unit||line.unit,...(r.kind==='porder'?{group:this.groupOf(line.product)}:{})}));if(r.kind==='order')shown.channel=this.channelOf(document);return {document:shown,...(r.kind==='order'?{released:this.released(document)}:{}),...(r.kind==='register'?{moves:this.through(document)}:this.around(document))}}
   case 'choices':return this.choices(String(r.kind),r);
   case 'create':{const kind=this.kind(r.kind);this.need(`${kind.key}.${r.number?'modify':'create'}`);const document=this.create(String(r.kind),r);return r.kind==='order'?{document,warning:this.over(document.party)}:{document}}
   case 'release':this.need('counts.modify');return {document:this.release(r.number)};
   case 'periods.list':this.need('periods.view');return this.periods();
   case 'periods.close':this.need('periods.validate');return this.closePeriod(r);
   case 'periods.open':this.need('periods.validate');return this.openPeriod(r);
   case 'validate':if(r.kind==='count'){this.need('counts.validate');return {document:this.countDone(r.number)}}this.need('deliveries.validate');return {document:this.validate(r.number)};
   case 'close':{const kind=this.kind(r.kind);if(r.kind==='register'){this.need('registers.view');return {document:this.tillDone(r)}}if(kind.role!=='order'&&r.kind!=='request')no('Only an order can be closed');this.need(`${kind.key}.modify`);return {document:this.close(String(r.kind),r.number)}}
   case 'post':this.need(`${this.kind(r.kind).key}.post`);if(r.kind==='payment')alone(this.load(r.number,'payment'));return {document:this.postDocument(String(r.kind),r.number)};
   case 'delete':this.need(`${this.kind(r.kind).key}.delete`);if(r.kind==='payment')alone(this.load(r.number,'payment'));return this.remove(String(r.kind),r.number);
   case 'discount.ask':this.need('discounts.create');return {document:this.ask(r)};
   case 'discount.decide':this.need('discounts.validate');return {document:this.decide(r)};
   case 'prefs.save':return this.prefer(r);
   case 'alerts.do':return change(this,r);
   case 'notices.get':return settings(this);
   case 'notices.save':return choose(this,r);
   case 'notices.test':return test(this);
   case 'device.add':return addDevice(this,r);
   case 'device.remove':return removeDevice(this,r);
   case 'rates.look':this.need('currencies.modify');return this.rateCodes();
   case 'rates.today':this.need('currencies.modify');return this.rateToday(r);
   case 'mails.list':return this.mails(r);
   case 'mails.retry':this.admin();this.set("UPDATE mails SET state = 'Waiting', tries = 0, error = '' WHERE id = ? AND state <> 'Sent'",count(String(r.id),'Email',1,999999999));return {};
   case 'mails.test':this.admin();return this.mailTest();
   case 'movements.list':return this.movements(r);
   case 'entries.list':return this.entries(r);
   case 'balances':return this.balances(r);
   case 'journal':this.need('entries.create');return this.journal(r);
  }
  if(Object.hasOwn(BANK,action))return BANK[action](this,r);if(Object.hasOwn(QUERIES,action))return QUERIES[action](this,r);
  if(Object.hasOwn(FIGURES,action))return FIGURES[action](this,r);
  if(Object.hasOwn(REPORTS,action))return REPORTS[action](this,r);
  const [table,verb]=action.split('.');
  if(Object.hasOwn(TABLES,table)&&(verb==='list'||verb==='save')){
   const key=HOLDERS[table]||table;if(table==='sites')this.admin();else if(action!=='terms.list'||!this.can('customers.view')&&!this.can('suppliers.view'))this.need(`${key}.${verb==='list'?'view':flag(r.isNew)?'create':'modify'}`);
   return verb==='list'?{[table]:table==='accounts'?this.all(table).map(row=>this.typedAccount(row)):this.all(table)}:this.saveRecord(table,object(r.record,TABLES[table]),flag(r.isNew));
  }
  return no('Unknown action',404);
 }

 // Branches
 /** The branches this person may work in. */
 mine():string[]{const every=this.all('sites').map(site=>site.code);return this.user!.role===ADMIN?every:every.filter(site=>this.user!.sites.includes(site))}
 /** The branches asked for, or all of one's own. */
 scope(r:Json):string[]{
  const wanted=r.sites,mine=this.mine();if(wanted===undefined||wanted===null||Array.isArray(wanted)&&!wanted.length)return mine;
  if(!Array.isArray(wanted)||wanted.some(site=>!mine.includes(site)))return no('You have no access to this branch',403);return mine.filter(site=>wanted.includes(site));
 }
 /** The branch of a new document. */
 place(r:Json):string{
  const mine=this.mine(),wanted=r.site||(mine.includes(this.company!.site)?this.company!.site:mine[0]||'');
  if(!mine.includes(wanted))no('You have no access to this branch',403);if(!this.record('sites',wanted)!.active)no(`Branch ${wanted} is not active`);return wanted;
 }

 // People
 can(permission:string){return !!this.user&&(this.user.role===ADMIN||this.user.permissions.includes(permission))}
 need(permission:string){if(!PERMISSIONS.includes(permission))no('This is not possible here');if(!this.can(permission))no('You are not authorised to do this. Ask an administrator for access.',403)}
 admin(){if(this.user?.role!==ADMIN)no('Only an administrator can do this',403)}
 /** Whose Tote this is: the login the company was created with. Nobody else sees the user log or the signs of copying, or changes anything of that login. */
 owner(id=this.user?.id):boolean{return id!==undefined&&!!this.row('SELECT 1 AS n FROM users WHERE id = ? AND role = ? AND id = (SELECT MIN(id) FROM users)',id,ADMIN)}
 onlyOwner(){this.admin();if(!this.owner())no('Only the owner can do this',403)}
 private signedIn(token:string):User|null{
  const found=this.row('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user WHERE token = ? AND expires > ? AND active = 1',digest(token),this.now);
  return found?person(found):null;
 }
 private open(user:number,seconds=SESSION_SECONDS):string{
  this.set('DELETE FROM sessions WHERE expires <= ?',this.now);const token=randomBytes(32).toString('hex');
  this.set('INSERT INTO sessions VALUES (?, ?, ?)',digest(token),user,this.now+seconds);return token;
 }
 private boot():Json{
  if(!this.company)return {state:'setup'};
  const {name,logo}=this.company;if(!this.user)return {state:'signin',company:{name,logo}};
  const {currency,site,headOffice='',siteName,legalName,address,phone,email,registrationNumber,taxNumber,website,installPhone,deliveryPhone,supportPhone,invoiceTerms,customerAccount,supplierAccount,bankAccount,posAccount,cashAccount,expiryDays,fiscalYearStart,posting=AT_ONCE}=this.company,mine=this.mine();return {state:'ready',company:{posting,name,logo,currency,site,headOffice,headOfficeName:this.record('sites',headOffice)?.name||'',siteName,legalName,address,phone,email,registrationNumber,taxNumber,website,installPhone,deliveryPhone,supportPhone,invoiceTerms,customerAccount,supplierAccount,bankAccount,posAccount,cashAccount,expiryDays,fiscalYearStart},user:this.user,
   colors:this.colors(mine),
   ...(this.can('entries.view')||this.can('accounts.view')?{accounts:Object.fromEntries(this.all('accounts').map(({code,name})=>[code,name]))}:{}), // Said when the mouse is over an account number
   sites:this.all('sites').filter(site=>mine.includes(site.code)).map(({code,name,region,active,address,phone})=>({code,name,region,active,address:address||'',phone:phone||''})),
   rates:this.all('currencies').filter(one=>one.active).map(({code,name,rates})=>{const line=rates.filter((one:Json)=>one.from<=today()).at(-1);return {code,name,rate:line?.rate||'',from:line?.from||''}}),
   prefs:Object.fromEntries(this.rows('SELECT key,value FROM prefs WHERE user = ? ORDER BY key',this.user.id).map(row=>[row.key,JSON.parse(row.value)])),...(this.owner()?{owner:true}:{})};
 }
 private colors(mine:string[]):Json{
  const regions=this.colorsOf('sites'),seen=new Set(this.all('sites').filter(site=>mine.includes(site.code)).map(COLORED.sites));
  return {region:Object.fromEntries([...regions].filter(([name])=>seen.has(name))),category:Object.fromEntries(this.colorsOf('categories')),brand:Object.fromEntries(this.colorsOf('brands'))};
 }
 private setup(r:Json):Reply{
  if(this.company)no('The company already exists',409);
  const company=companyOf(object(r.company,'Company')),given=object(r.administrator,'Administrator');
  this.set('INSERT INTO company VALUES (1, ?)',JSON.stringify(company));this.company=company;
  for(const table of ['sites','categories'])for(const record of r[table]?this.lines(r[table]):[])this.saveRecord(table,{...record,active:true},true);
  if(r.sites&&!this.record('sites',company.site))no('The first branch must be one of the branches');if(company.headOffice&&!this.record('sites',company.headOffice)&&company.headOffice!==company.site)no('The head office must be one of the branches');this.chart();
  const id=this.write({username:given.username,name:given.name,role:ADMIN,permissions:[],active:true,password:given.password});
  this.user=this.find(id);return {status:200,body:this.boot(),token:this.open(id)};
 }
 private signIn(r:Json,caller:Caller):Reply{
  const username=typeof r.username==='string'?r.username.trim().toLowerCase().slice(0,100):'',password=typeof r.password==='string'?r.password.slice(0,1000):'';
  const from=placeOf(caller.ip),here=`IN ${from} ${username}`,used=!!this.row('SELECT 1 AS n FROM visits WHERE username = ? AND ip = ? LIMIT 1',username,caller.ip);
  // Before the password is looked at: that takes the computer a moment, which is what someone who floods it is after
  if(this.held(here,TRIES))return {status:429,body:{error:'Too many wrong passwords. Try again in 5 minutes.'}};
  if(this.held('AT '+from,FROM_ONE)||!used&&(this.held('TO '+username,FOR_ONE)||this.held('ALL',ALTOGETHER)))return {status:429,body:{error:'Too many wrong passwords. Try again later.'}};
  const found=this.row('SELECT * FROM users WHERE username = ?',username),right=matches(password,found?found.password:NOBODY);
  if(!found||!right||!found.active){
   this.miss(here,LOCK_SECONDS,true);this.miss('AT '+from,2*LOCK_SECONDS);this.miss('TO '+username,3600);this.miss('ALL',2*LOCK_SECONDS);
   return {status:401,body:{error:'The user name or password is wrong'}};
  }
  const blocked=this.overVpn(caller,username);if(blocked)return blocked;
  this.set('DELETE FROM failures WHERE username = ?',here);this.user=person(found);return {status:200,body:this.boot(),token:this.open(found.id,r.remember===true?REMEMBER_SECONDS:SESSION_SECONDS)};
 }
 /** A sign-in or any other request over a VPN or datacenter is turned away, so nobody hides where they come from. The owner's own marked devices and this computer get through, and TOTE_VPN_OFF lifts it. */
 private overVpn(caller:Caller,username:string,what='Blocked a sign-in over a VPN'):Reply|undefined{
  if(process.env.TOTE_VPN_OFF==='1'||caller.ip==='127.0.0.1'||caller.ip==='Unknown'||marked(this,caller)||!datacenter(caller.ip))return undefined;
  sign(this,caller,what,username);return {status:403,body:{error:'Tote cannot be opened over a VPN or anonymiser. Turn it off and try again.',vpn:true}};
 }
 private find(id:unknown):User{const found=Number.isInteger(id)?this.row('SELECT * FROM users WHERE id = ?',id):undefined;return found?person(found):no('This user does not exist',404)}
 /** Adds a user, or changes the one with this id. An empty password keeps the present one. */
 private write(given:Json,id?:number):number{
  const username=words(given.username,'User name',32,true).toLowerCase(),name=words(given.name,'Full name',80,true),role=String(given.role);
  if(!USERNAME.test(username))no('User name needs 3 to 32 letters, digits, dots, - or _');
  if(!ROLES.includes(role))no('Choose a role from the list');
  const permissions=JSON.stringify(permissionsOf(role,given.permissions)),active=flag(given.active)?1:0,same=this.row('SELECT id FROM users WHERE username = ?',username);
  const wanted=given.sites===undefined?[this.company!.site]:given.sites,known=this.all('sites').map(site=>site.code);
  if(role!==ADMIN&&(!Array.isArray(wanted)||!wanted.length||wanted.some(site=>!known.includes(site))))no('Choose at least one branch');
  const sites=JSON.stringify(role===ADMIN?[]:known.filter(site=>wanted.includes(site)));
  if(same&&same.id!==id)no(`User name ${username} is already taken`);
  if(id===undefined)return Number(this.set('INSERT INTO users (username,name,role,permissions,sites,active,password) VALUES (?,?,?,?,?,?,?)',username,name,role,permissions,sites,active,newPassword(given.password)).lastInsertRowid);
  this.set('UPDATE users SET username=?, name=?, role=?, permissions=?, sites=?, active=? WHERE id=?',username,name,role,permissions,sites,active,id);
  if(given.password)this.set('UPDATE users SET password=? WHERE id=?',newPassword(given.password),id);
  return id;
 }
 private saveUser(given:Json,token:string):Json{
  if(given.id===undefined||given.id===null)return {user:this.find(this.write(given))};
  const before=this.find(given.id);if(this.owner(before.id!)&&!this.owner())no('This is the account of the developer of Tote. Only the developer can change it',403);
  const id=this.write(given,before.id),after=this.find(id);
  if(id===this.user!.id&&(!after.active||after.role!==ADMIN))no('You cannot remove your own administrator access');
  if(this.owner(id)&&after.username!==before.username)for(const table of ['visits','acts'])this.set(`UPDATE ${table} SET username = ? WHERE username = ?`,after.username,before.username); // Under the old login, others would see it
  if(id===this.user!.id)this.user=after; // The log writes this change under the login of now
  if(!after.active||given.password||after.role===ADMIN)this.stopLink(id);
  if(!after.active||given.password){this.set('DELETE FROM sessions WHERE user = ? AND token <> ?',id,digest(token));this.set('DELETE FROM devices WHERE user = ?',id)}
  return {user:after};
 }

 // A link that signs one person in for some days, without a password. Only its digest is kept, so it shows once
 private links():Json{return {now:this.now,address:outside(),links:this.rows('SELECT links.user,made,expires,used FROM links JOIN users ON users.id = links.user WHERE expires > ? ORDER BY links.user',this.now)}}
 private makeLink(r:Json):Json{
  const user=this.find(r.user),days=count(r.days,'Days',1,30);
  if(user.role===ADMIN)no('An administrator signs in with a password, not with a link');if(!user.active)no(`${user.name} is not active`);
  this.stopLink(user.id!);const token=randomBytes(32).toString('hex'),expires=this.now+days*86400;
  this.set('INSERT INTO links VALUES (?, ?, ?, ?, 0)',user.id,digest(token),this.now,expires);return {token,expires};
 }
 /** Ends the link of someone, and whoever is signed in with it: their session ends at the same second as the link. */
 private stopLink(user:number){this.set('DELETE FROM sessions WHERE user = ? AND expires IN (SELECT expires FROM links WHERE user = ?)',user,user);this.set('DELETE FROM links WHERE user = ?',user);this.set('DELETE FROM devices WHERE user = ? AND ends > 0',user)}
 private byLink(r:Json,caller:Caller):Reply{
  const given=typeof r.link==='string'&&/^[0-9a-f]{64}$/.test(r.link)?r.link:'',found=given?this.row('SELECT users.*, links.expires FROM links JOIN users ON users.id = links.user WHERE token = ? AND expires > ? AND active = 1',digest(given),this.now):undefined;
  if(!found||found.role===ADMIN)return {status:401,body:{error:'This link has ended or was replaced. Ask your administrator for a new one.'}};
  const blocked=this.overVpn(caller,found.username);if(blocked)return blocked;
  this.set('UPDATE links SET used = ? WHERE user = ?',this.now,found.id);this.user=person(found);return {status:200,body:this.boot(),token:this.open(found.id,found.expires-this.now)};
 }

 /** Starts fresh: without the documents and all that follows from them, or without anything at all. A checked copy is made first. */
 private clear(r:Json,caller:Caller):Reply{
  this.admin();const all=r.what==='all';if(!all&&r.what!=='documents')no('Choose what to clear');if(all&&caller.ip!=='127.0.0.1')no('Everything can be cleared only on the computer Tote runs on. A stranger could create the company again before you.');
  if(typeof r.name!=='string'||r.name.trim()!==this.company!.name)no('Type the name of the company exactly as it is');
  this.prove(r.password,'The password is wrong');
  // This request holds the database, so nobody can add anything between the copy and the clearing
  const folder=join(dirname(this.path),'backups'),copy=join(folder,`before-clearing-${new Date().toISOString().slice(0,19).replaceAll(':','-')}-${randomBytes(2).toString('hex')}.sqlite`);mkdirSync(folder,{recursive:true,mode:0o700});
  const from=new DatabaseSync(this.path,{readOnly:true});try{from.prepare('VACUUM INTO ?').run(copy)}finally{from.close()}
  chmodSync(copy,0o600);const made=new DatabaseSync(copy,{readOnly:true});try{if(made.prepare('PRAGMA integrity_check').get()!.integrity_check!=='ok')no('The copy could not be made, so nothing was cleared')}finally{made.close()}
  for(const table of [...CLEARED,...(all?[...Object.keys(TABLES),'company','users','sessions','failures','links','prefs','visits','acts','signs','mine',...OWN]:[])])this.set(`DELETE FROM ${table}`);
  if(all)return {status:200,body:{copy},token:''};
  this.set(`DELETE FROM prefs WHERE key NOT IN (${[...Object.keys(PREFS),'notify'].map(key=>`'${key}'`)})`);return {status:200,body:{copy}}; // What the bell had shown is gone
 }
 private changePassword(r:Json,token:string):Json{
  const id=this.user!.id;this.prove(r.current,'The current password is wrong');
  this.set('UPDATE users SET password=? WHERE id=?',newPassword(r.password),id);this.set('DELETE FROM sessions WHERE user = ? AND token <> ?',id,digest(token));this.set('DELETE FROM links WHERE user = ?',id);this.set('DELETE FROM devices WHERE user = ?',id);return {};
 }

 /** How someone set up a screen, kept with their login. */
 private prefer(r:Json):Json{
  const value=JSON.stringify(r.value??null);if(!Object.hasOwn(PREFS,r.key)||[...value].length>PREFS[r.key])no('This cannot be kept');this.keepPref(r.key,value);return {};
 }
 keepPref(key:string,value:string){this.set('INSERT INTO prefs VALUES (?, ?, ?) ON CONFLICT(user, key) DO UPDATE SET value = excluded.value',this.user!.id,key,value)}

 // Company and common data
 private saveCompany(given:Json):Json{
  const company=companyOf({...given,mail:given.mail===undefined?this.company!.mail:given.mail});
  if(company.currency!==this.company!.currency&&this.row('SELECT 1 FROM documents UNION SELECT 1 FROM entries LIMIT 1'))no('The currency cannot change once there are documents');
  if(company.site!==this.company!.site&&!this.record('sites',company.site))no(`Branch ${company.site} does not exist`);
  if(company.headOffice&&!this.record('sites',company.headOffice))no(`Branch ${company.headOffice} does not exist`);
  this.set('UPDATE company SET payload = ?',JSON.stringify(company));this.company=company;this.chart();return {company};
 }
 /** The accounts of the profile are always in the chart of accounts, and its branch among the branches. */
 private chart(){
  const {site,siteName}=this.company!;this.set('INSERT OR IGNORE INTO sites VALUES (?, ?)',site,JSON.stringify({code:site,name:siteName,active:true,region:[...siteName].slice(0,40).join(''),address:'',phone:''}));
  for(const [key,name] of Object.entries(ACCOUNTS))if(this.company![key])this.set('INSERT OR IGNORE INTO accounts VALUES (?, ?)',this.company![key],JSON.stringify({code:this.company![key],name,active:true,type:TYPES[key]}));
 }
 /** The accounts of the profile have their type from the start. */
 typedAccount(account:Json):Json{const main=account.under?this.record('accounts',account.under):null;if(main)return {...account,type:this.typedAccount(main).type};return {...account,type:account.type||TYPES[Object.keys(ACCOUNTS).find(key=>this.company![key]===account.code)||'']||''}}
 /** The main account of each account that is under one. A main account shows the total of its own entries and of those under it. */
 mains():Map<string,string>{return new Map(this.all('accounts').filter(row=>row.under).map(row=>[row.code,row.under]))}
 /** An account and those under it. */
 family(account:string):string[]{return [account,...[...this.mains()].filter(one=>one[1]===account).map(one=>one[0])]}
 /** Where money that is not cash goes: the banks under the bank account, the machines under the POS account, or that account itself while it has none. A card goes to either. */
 private banks(method:string):{code:string;name:string}[]{
  const {bankAccount:bank,posAccount:pos}=this.company!,all=this.all('accounts');
  return (pos&&/^POS/.test(method)?[pos]:pos&&pos!==bank&&method==='Card'?[pos,bank]:[bank]).filter(Boolean).flatMap(main=>{const under=all.filter(row=>row.under===main&&row.active);return under.length?under:all.filter(row=>row.code===main)}).map(({code,name})=>({code,name}));
 }
 banking():Json{return Object.fromEntries(METHODS.filter(method=>method!=='Cash').map(method=>[method,this.banks(method)]))}
 /** The accounts under a main one take the numbers of its own ten: 1001 to 1009 under 1000. A main account that does not end in a number has no such limit. */
 private inTen(main:string,key:string){const ten=tenOf(main);if(ten&&!ten.includes(key))no(ten.length?`Account ${key} cannot be under ${main}: its accounts are ${ten[0]} to ${ten.at(-1)}`:`Account ${main} has no numbers left for accounts under it`)}
 /** Another number for an account, everywhere it is written. No amount changes. The accounts under a main one move with it. */
 private renumber(r:Json):Json{
  this.admin();const from=this.known('accounts',r.from),to=code(r.to,'New number');if(!ACCOUNT.test(to))no('Account code can have letters and digits only');if(this.record('accounts',to))no(`Account ${to} already exists`);const held=this.record('accounts',from)!;if(held.under)this.inTen(held.under,to);
  const under=this.family(from).slice(1),old=tenOf(from),next=tenOf(to),moves=under.map((code):[string,string]=>{const at=old?old.indexOf(code):-1,into=at<0?code:next?.[at]||'';if(!into)no(`Account ${code} has no number under ${to}`);if(into!==code&&this.record('accounts',into))no(`Account ${into} already exists`);return [code,into]});
  this.moveAccount(from,to);for(const [code,into] of moves)if(into!==code)this.moveAccount(code,into);return {code:to};
 }
 private moveAccount(from:string,to:string){
  this.set('UPDATE accounts SET code = ?, payload = ? WHERE code = ?',to,JSON.stringify({...this.record('accounts',from)!,code:to}),from);this.set('UPDATE entries SET account = ? WHERE account = ?',to,from);
  for(const row of this.all('accounts'))if(row.under===from)this.set('UPDATE accounts SET payload = ? WHERE code = ?',JSON.stringify({...row,under:to}),row.code);
  const put=(held:Json)=>{for(const key of ['account','bankAccount'])if(held[key]===from)held[key]=to;return JSON.stringify(held)};
  for(const row of this.rows("SELECT number,payload FROM documents WHERE json_extract(payload,'$.account') = ? OR json_extract(payload,'$.bankAccount') = ?",from,from))this.set('UPDATE documents SET payload = ? WHERE number = ?',put(JSON.parse(row.payload)),row.number);
  for(const row of this.rows("SELECT id,payload FROM queries WHERE json_extract(payload,'$.account') = ?",from))this.set('UPDATE queries SET payload = ? WHERE id = ?',put(JSON.parse(row.payload)),row.id);
  for(const key of Object.keys(ACCOUNTS))if(this.company![key]===from)this.company![key]=to;this.set('UPDATE company SET payload = ?',JSON.stringify(this.company));
 }
 all(table:string):Json[]{return this.rows(`SELECT payload FROM ${table} ORDER BY code`).map(row=>JSON.parse(row.payload))}
 record(table:string,key:unknown):Json|null{return this.stored(`SELECT payload FROM ${table} WHERE code = ?`,String(key??''))}
 private known(table:string,value:unknown):string{const key=code(value,TABLES[table]);if(!this.record(table,key))no(`${TABLES[table]} ${key} does not exist`);return key}
 /** Rates with the day each one starts. */
 private dated(given:unknown,high:bigint):Json[]{
  const rates=this.lines(given).map((line,at)=>{
   const rate=money(line.rate,`Line ${at+1} rate`);if(high&&(rate<ZERO||rate>high))no(`Line ${at+1}: rate must be 0 to ${high/UNIT}`);if(!high&&rate<=ZERO)no(`Line ${at+1}: rate must be above 0`);
   return {from:dateOf(line.from,`Line ${at+1} start date`,true),rate:text(rate)};
  }).sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:0);
  if(new Set(rates.map(line=>line.from)).size!==rates.length)no('Two rates have the same start date');return rates;
 }
 private optional(value:unknown,name:string):string{return words(value,name,20)?code(value,name):''}
 /** The chain a shop belongs to: another customer, such as its head office, that belongs to none itself. It gathers figures; each shop keeps its own credit. */
 private chainFor(key:string,given:Json,before:Json|null|undefined):string{
  const was=before?.chain??'',chain=this.optional(given.chain===undefined?was:given.chain,'Chain');if(!chain||chain===was)return chain;
  if(chain===key)no('A customer cannot be a shop of itself');const head=this.active('customers',chain);if(head.chain)no(`Customer ${chain} is a shop of ${head.chain}. Choose ${head.chain}`);
  if(this.all('customers').some(one=>one.chain===key))no(`Customer ${key} has shops of its own, so it cannot be a shop itself`);return chain;
 }
 private saveRecord(table:string,given:Json,isNew:boolean):Json{
  const what=TABLES[table];let record:Json;
  if(table==='rules'){
   const rule=code(given.rule,'Tax rule'),level=code(given.level,'Tax level'),tax=code(given.tax,'Tax');if(!this.record('taxes',tax))no(`Tax ${tax} does not exist`);
   record={code:`${rule}/${level}`,rule,level,tax,active:flag(given.active)};
  }else{
   const key=code(given.code,`${what} code`);if(table==='accounts'&&!ACCOUNT.test(key))no('Account code can have letters and digits only');
   record={code:key,name:words(given.name,'Name',80,true),active:flag(given.active)};
  }
  const key=record.code,before=this.record(table,key);
  if(isNew&&before)no(`${what} ${key} already exists`);if(!isNew&&!before)no(`${what} ${key} does not exist`,404);
  if(table==='customers'||table==='suppliers')record={...record,phone:phone(given.phone),email:mail(given.email),address:words(given.address,'Address',300),taxNumber:words(given.taxNumber,'Tax number',40),taxRule:this.optional(given.taxRule,'Tax rule')};
  if(table==='customers'||table==='suppliers'){
   const was:Json={terms:before?.terms??'',...(table==='customers'?{credit:before?.credit??'Free',limit:before?.limit??text(ZERO)}:{})},now:Json={terms:this.optional(given.terms===undefined?was.terms:given.terms,'Payment term')};
   if(now.terms&&now.terms!==was.terms)this.active('terms',now.terms);
   if(table==='customers'){now.credit=given.credit===undefined?was.credit:given.credit;const limit=money((given.limit===undefined?was.limit:given.limit)||'0','Authorised credit');now.limit=text(limit);if(!CREDITS.includes(now.credit)||limit<ZERO)no('Choose the credit control, and an authorised credit of 0 or more')}
   if(table==='customers')Object.assign(record,whereabouts(given,before||undefined),{chain:this.chainFor(key,given,before)});if(Object.keys(now).some(name=>now[name]!==was[name]))this.need('credit.modify');Object.assign(record,now);
  }
  if(table==='accounts'){
   const kept=given.type||before?.type||'',under=given.under===undefined?before?.under||'':words(given.under,'Main account',20).toUpperCase();if(kept&&!KEPT.includes(kept))no('Choose the type of the account');record.type=kept;
   if(under){const main=this.record('accounts',under);if(!main||under===key)no(`Account ${under} does not exist`);if(main!.under)no(`Account ${under} is itself under ${main!.under}`);if(this.family(key).length>1)no(`Account ${key} has accounts under it`)}record.under=under;
   if(under&&(!before||before.under!==under))this.inTen(under,key);
  }
  if(table==='terms')record={...record,days:count(given.days||'0','Days',0,3650),months:count(given.months||'0','Months',0,120),end:flag(given.end)};
  if(table==='prices')record={...record,...this.priceList(given)};
  if(table==='products'){
   const price=money(given.price,'Price'),purchasePrice=money(given.purchasePrice||'0','Purchase price');if(price<ZERO||purchasePrice<ZERO)no('Price must be 0 or more');
   const stock=flag(given.stock),brand=given.brand?this.known('brands',given.brand):'',box=words(given.boxUnit,'Box unit',10).toUpperCase(),expiry=stock&&flag(given.expiry),sub=words(given.subBrand,'Sub brand',80),boxPrice=given.boxPrice?money(given.boxPrice,'Box price'):null;
   if(sub&&(!brand||!this.record('brands',brand)!.subBrands.includes(sub)))no(`Sub brand ${sub} does not belong to this brand`);if(boxPrice!==null&&boxPrice<ZERO)no('Price must be 0 or more');
   const minimums:Json={};for(const [site,typed] of Object.entries(object(given.minimums||{},'Minimum stock')).sort(([a],[b])=>a<b?-1:1)){const least=money(typed||'0','Minimum stock');if(least<ZERO||!this.record('sites',site))no('Minimum stock must be 0 or more, for a branch that exists');if(least)minimums[site]=text(least)}
   record={...record,category:this.known('categories',given.category),brand,subBrand:sub,unit:words(given.unit,'Unit',10,true).toUpperCase(),price:text(price),purchasePrice:text(purchasePrice),
    boxUnit:box,boxSize:box?count(given.boxSize,'Units per box',2,100000):1,boxPrice:box&&boxPrice!==null?text(boxPrice):'',
    taxLevel:this.optional(given.taxLevel,'Tax level'),stock,expiry,minimums:stock?minimums:{},negative:stock&&!expiry&&flag(given.negative)};
   if(box&&box===record.unit)no('The box and the unit need different names');
   if(before&&['stock','unit','expiry'].some(name=>before[name]!==record[name])&&this.row('SELECT 1 FROM movements WHERE product = ?',key))no('The unit, stock and expiry management cannot change once there are stock movements');
  }
  if(table==='taxes')record={...record,rates:this.dated(given.rates,HUNDRED)};
  if(table==='currencies'){if(!CURRENCIES.has(key)||key===this.company!.currency)no('Choose another currency from the list');record={...record,rates:this.dated(given.rates,ZERO)}}
  if(table==='categories'){if(!GROUPS.includes(given.group))no(`Choose ${GROUPS.join(' or ')}`);record={...record,group:given.group}}
  if(table==='brands'){const names=Array.isArray(given.subBrands)?given.subBrands.map(name=>words(name,'Sub brand',80,true)):[];if(names.length>200||new Set(names).size!==names.length)no('Every sub brand must be different');record={...record,subBrands:names}}
  if(table==='sites'){
   if(!SHORT.test(key))no('Branch code can have 1 to 5 letters or digits');if(key===this.company!.site&&!record.active)no('The first branch stays active');
   record={...record,region:words(given.region,'Region',40)||[...record.name].slice(0,40).join(''),address:words(given.address,'Address',300),phone:phone(given.phone)};
  }
  if(COLORED[table])record={...record,color:this.colorFor(table,record,before,given)};
  this.set(`INSERT INTO ${table} VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET payload = excluded.payload`,key,JSON.stringify(record));return {record};
 }
 /** The colour of each region, category or brand. One that has none yet is given the next free one, and keeps it. */
 private colorsOf(table:string):Map<string,string>{
  const rows=this.all(table),of=COLORED[table],found=new Map<string,string>(),taken=new Set<string>();
  for(const row of rows)if(row.color&&!found.has(of(row))&&!taken.has(row.color)){found.set(of(row),row.color);taken.add(row.color)}
  for(const row of rows){let color=found.get(of(row));if(!color){color=nextColor(taken);found.set(of(row),color);taken.add(color)}if(row.color!==color)this.set(`UPDATE ${table} SET payload = ? WHERE code = ?`,JSON.stringify({...row,color}),row.code)}
  return found;
 }
 /** The colour a record is saved with: the one chosen, else the one it has, else the next free one. No two of a kind have the same. */
 private colorFor(table:string,record:Json,before:Json|null,given:Json):string{
  const of=COLORED[table],key=of(record),held=this.colorsOf(table),was=before?held.get(of(before)):undefined,wanted=words(given.color,'Colour',7).toLowerCase(),alike=table==='sites'?this.all('sites').filter(row=>row.code!==record.code):[];let color=held.get(key);
  if(wanted&&wanted!==was&&wanted!==color){
   if(!isColor(wanted))no('Choose a colour from the list');const holder=[...held].find(([,one])=>one===wanted)?.[0];if(holder!==undefined)no(`${table==='sites'?holder:this.record(table,holder)!.name} already has this colour`);
   color=wanted;for(const row of alike)if(of(row)===key)this.set('UPDATE sites SET payload = ? WHERE code = ?',JSON.stringify({...row,color}),row.code);
  }
  return color||(was&&!alike.some(row=>of(row)===of(before!))?was:nextColor(new Set(held.values()))); // A region that only gets another name keeps its colour
 }
 /** Prices for one customer or for all, from some quantity on, in the company's currency and without tax. */
 private priceList(given:Json):Json{
  const from=dateOf(given.from,'Start date',true),to=dateOf(given.to,'End date');if(to&&to<from)no('The end date is before the start date');
  const lines=this.lines(given.lines,COUNTED).map((line,index)=>{
   const at=`Line ${index+1}`,product=this.record('products',this.known('products',line.product))!,minimum=money(line.minimum||'0',`${at} quantity`),price=money(line.price,`${at} price`);if(minimum<ZERO||price<ZERO)no(`${at}: quantity and price must be 0 or more`);
   return {product:product.code,pack:this.packed(product,line,at).pack,minimum:text(minimum),price:text(price)};
  });
  if(new Set(lines.map(line=>[line.product,line.pack,line.minimum].join('\n'))).size!==lines.length)no('Two lines have the same product, unit and quantity');
  return {customer:given.customer?this.known('customers',given.customer):'',from,to,lines};
 }
 /** The price in the company's currency: the customer's own list before the general one, then the highest quantity reached, then the newest list. */
 private listed(lists:Json[],party:string,product:Json,pack:string,size:number,quantity:bigint):bigint{
  for(const customer of [party,'']){
   let best:{least:bigint;list:Json;price:string}|null=null;
   for(const list of lists)if(list.customer===customer)for(const line of list.lines){
    const least=saved(line.minimum);if(line.product!==product.code||line.pack!==pack||least>quantity)continue;
    if(!best||least>best.least||least===best.least&&(list.from>best.list.from||list.from===best.list.from&&list.code>best.list.code))best={least,list,price:line.price};
   }
   if(best)return saved(best.price);
  }
  return pack==='box'&&product.boxPrice?saved(product.boxPrice):saved(product.price)*BigInt(size);
 }
 private lists(date:string):Json[]{return this.all('prices').filter(one=>one.active&&one.from<=date&&(!one.to||date<=one.to))}
 private active(table:string,value:unknown):Json{
  const name=TABLES[table],key=code(value,name),found=this.record(table,key);
  if(!found)return no(`${name} ${key} does not exist`);if(!found.active)no(`${name} ${key} is not active`);return found;
 }
 /** Tote crosses the tax rule of the customer or supplier with the tax level of the product, and takes the latest rate that has started. */
 private taxFor(party:Json,product:Json,date:string):{tax:string;rate:string}{
  if(!party.taxRule||!product.taxLevel)return {tax:'',rate:text(ZERO)};
  const rule=this.record('rules',`${party.taxRule}/${product.taxLevel}`);if(!rule||!rule.active)return no(`No tax determination applies to rule ${party.taxRule} and level ${product.taxLevel}`);
  const started=this.record('taxes',rule.tax)!.rates.filter((line:Json)=>line.from<=date).at(-1);if(!started)return no(`Tax ${rule.tax} has no rate on this date`);
  return {tax:rule.tax,rate:started.rate};
 }

 // Documents
 private kind(kind:unknown){return typeof kind==='string'&&Object.hasOwn(kinds,kind)?kinds[kind]:no('Unknown document type')}
 load(number:unknown,kind:string):Json{
  const found=this.stored('SELECT payload FROM documents WHERE number = ? AND kind = ?',String(number??''),kind)||no(`This ${kinds[kind].title.toLowerCase()} does not exist`,404);
  const mine=this.mine();if(!mine.includes(found.site)&&!mine.includes(found.to)&&!mine.includes(found.from))no('You have no access to this branch',403);if(kind==='register'&&found.createdBy!==this.user!.username&&!this.can('registers.modify'))no('This is the cash register of someone else',403);return found;
 }
 every(kind:string):Json[]{return this.rows('SELECT payload FROM documents WHERE kind = ? ORDER BY id DESC',kind).map(row=>JSON.parse(row.payload))}
 /** Those of the branches asked for. */
 near(kind:string,r:Json):Json[]{const sites=this.scope(r);return this.every(kind).filter(document=>sites.includes(document.site))}
 /** The latest rate that has started. The document keeps it, so a later rate changes nothing that is there. */
 rateFor(currency:unknown,date:string):string{
  if(currency===this.company!.currency)return text(UNIT);
  const started=this.active('currencies',currency).rates.filter((line:Json)=>line.from<=date).at(-1);return started?started.rate:no(`Currency ${currency} has no rate on this date`);
 }
 /** The currency of a ledger, and what turns an amount of an entry into it: at the rate in force on the day of that entry, never at another day's. */
 ledger(given:unknown):{code:string;turn:(value:bigint,date:string,number:string)=>bigint}{
  const own=this.company!.currency,code=words(given,'Ledger currency',3).toUpperCase()||own;if(code===own)return {code,turn:value=>value};
  const rates:Json[]=this.record('currencies',code)?.rates||no(`${code} is not set up, so nothing can be shown in it. Add it under Conversion rates, or choose another ledger type`),known=new Map<string,bigint>();
  return {code,turn:(value,date,number)=>{
   if(value===ZERO)return ZERO;let rate=known.get(date);
   if(!rate){const started=rates.filter(line=>line.from<=date).at(-1);if(!started)no(`${code} has no rate on ${date.split('-').reverse().join('/')}, the date of entry ${number}. Add a rate from that date under Conversion rates, or choose another ledger type`);rate=saved(started!.rate);known.set(date,rate)}
   return divide(value*UNIT,rate);
  }};
 }
 named(document:Json):Json{
  const side=sides[kinds[document.kind].side],shown:Json={...document,partyName:side&&document.party?this.record(side.parties,document.party)?.name||'':document.from?`${this.record('sites',document.from)?.name} (head office)`:''};
  if(document.bankAccount)shown.bankName=this.record('accounts',document.bankAccount)?.name||'';
  if(shown.lines&&!this.can('margins.view'))shown.lines=shown.lines.map(({unitCost:_,...line}:Json)=>line); // What the goods cost is not for everyone
  return shown;
 }
 /** Who a document is for, how an invoice stands, and every document of the same order, from the quote to the payments, of the branches and kinds one may see. */
 private around(d:Json):Json{
  const own=d.from?d:d.kind==='transfer'&&d.order?this.stored("SELECT payload FROM documents WHERE number = ? AND kind = 'porder'",d.order):null;
  if(own){const mine=this.mine(),sent=this.rows("SELECT payload FROM documents WHERE kind = 'transfer' AND json_extract(payload,'$.order') = ? ORDER BY id",own.number).map(row=>JSON.parse(row.payload) as Json);return {related:[own,...sent].filter(one=>[one.site,one.from,one.to].some(site=>mine.includes(site))&&this.can(`${kinds[one.kind].key}.view`)).map(one=>this.named(one))}}
  const kind=kinds[d.kind],side=sides[kind.side];if(!side)return {related:[]};
  const party=d.party?this.record(side.parties,d.party):null,root=kind.role==='order'?d.number:d.order,order=root?this.stored('SELECT payload FROM documents WHERE number = ? AND kind = ?',root,side.order):null;
  const later=['move','back','bill','credit','pay'].map(role=>side[role] as string),made=order?this.rows(`SELECT payload FROM documents WHERE customer = ? AND kind IN (${marks(later)}) AND json_extract(payload,'$.order') = ? ORDER BY id`,order.party,...later,order.number).map(row=>JSON.parse(row.payload) as Json):[];
  const first=order?.first?this.stored('SELECT payload FROM documents WHERE number = ? AND kind = ?',order.first,side.first):null,mine=this.mine(),chain=[...(first?[first]:[]),...(order?[order]:[]),...later.flatMap(one=>made.filter(document=>document.kind===one))];
  return {related:chain.filter(one=>mine.includes(one.site)&&(this.can(`${kinds[one.kind].key}.view`)||one.kind==='invoice'&&this.ownBills()&&one.createdBy===this.user!.username)).map(one=>this.named(one)),...(party?{party:{name:party.name,address:party.address||'',phone:party.phone||'',email:party.email||'',taxNumber:party.taxNumber||'',rep:party.rep||''}}:{}),
   ...(d.terms?{terms:this.record('terms',d.terms)?.name||d.terms}:{}),...(kind.role==='bill'?{standing:this.standing(d.number,made,side)}:{})};
 }
 /** What was credited and paid on an invoice, in its own currency. Payments of the order go to its invoices, the first due first. */
 private standing(number:string,made:Json[],side:Json):Json{
  const bills=made.filter(one=>one.kind===side.bill).map(one=>({number:one.number as string,due:(one.due||one.date) as string,open:saved(one.total),credited:ZERO,paid:ZERO}));let pool=ZERO;
  for(const one of made){if(one.kind===side.credit){const bill=bills.find(bill=>bill.number===one.bill);if(bill){bill.open-=saved(one.total);bill.credited+=saved(one.total)}}else if(one.kind===side.pay)pool+=one.refund?-saved(one.amount):saved(one.amount)}
  for(const bill of bills)if(bill.open<ZERO){pool-=bill.open;bill.open=ZERO}
  for(const bill of [...bills].sort((a,b)=>a.due<b.due?-1:a.due>b.due?1:a.number<b.number?-1:1)){const part=pool<=ZERO?ZERO:pool<bill.open?pool:bill.open;pool-=part;bill.open-=part;bill.paid=part}
  const {credited,paid,open}=bills.find(bill=>bill.number===number)!;return {credited:text(credited),paid:text(paid),open:text(open)};
 }
 private list(r:Json):Json{
  this.seeing(r.kind);
  const from=dateOf(r.from,'Start date'),to=dateOf(r.to,'End date')||'9999-12-31',sites=this.scope(r),other=r.kind==='transfer'?'to':r.kind==='porder'?'from':'',own=r.kind==='register'&&!this.can('registers.modify')||r.kind==='invoice'&&this.ownBills(),paying=r.kind==='order'&&this.tillOnly()?` AND ${AT_TILL}`:'',where=`FROM documents WHERE kind = ? AND date BETWEEN ? AND ? AND (site IN (${marks(sites)})${other?` OR json_extract(payload,'$.${other}') IN (${marks(sites)})`:''})${own?" AND json_extract(payload,'$.createdBy') = ?":''}${paying}`,values=[r.kind,from,to,...sites,...(other?sites:[]),...(own?[this.user!.username]:[])]; // A transfer is also seen where the goods arrive, and the order of a branch at the head office
  return {total:this.row(`SELECT count(*) AS n ${where}`,...values)!.n,documents:this.rows(`SELECT payload ${where} ORDER BY id DESC LIMIT ?`,...values,LISTED).map(row=>this.named(JSON.parse(row.payload)))};
 }
 private number(kind:string,site:string):string{
  let next=Number(this.row('SELECT next FROM counters WHERE kind = ?',`${kind}/${site}`)?.next??1),number='';
  do{number=`${this.company!.prefixes[kind]||kinds[kind].example}${site}${String(next).padStart(8,'0')}`;next++}while(this.row('SELECT 1 FROM documents WHERE number = ? UNION SELECT 1 FROM entries WHERE number = ?',number,number));
  this.set('INSERT INTO counters VALUES (?, ?) ON CONFLICT(kind) DO UPDATE SET next = excluded.next',`${kind}/${site}`,next);return number;
 }
 /** What else is written on a document, such as the cell number or the carrier. What is not given follows from the document before it. */
 private more(kind:string,r:Json,from?:Json|null):Json{
  const asked=(flow as Json).more[kind] as string[][]|undefined;if(!asked)return {};const given=r.more===undefined?{}:object(r.more,'Details');if(Object.keys(given).some(key=>!asked.some(one=>one[0]===key)))no('Unknown detail');
  return {more:Object.fromEntries(asked.map(([key,label,type])=>{const value=given[key]??from?.more?.[key]??'';return [key,type==='date'?dateOf(value,label):type==='phone'?phone(value,label):type==='yes'?['','Yes','No'].includes(value)?value:no(`${label}: choose Yes or No`):words(value,label,type==='long'?200:60)]}))};
 }
 private make(kind:string,site:string,party:string,r:Json,rest:Json):Json{
  const document={kind,number:this.number(kind,site),site,party,date:day(r.date),reference:words(r.reference,'Reference',60),createdBy:this.user!.username,...rest,...this.more(kind,r,rest.first||rest.order?this.stored('SELECT payload FROM documents WHERE number = ?',rest.first||rest.order):null)};if(!['first','order'].includes(kinds[kind].role))this.stillOpen(document.date);
  this.set('INSERT INTO documents (number,kind,customer,site,date,payload) VALUES (?,?,?,?,?,?)',document.number,kind,party,site,document.date,JSON.stringify(document));this.log('Created',document);return this.named(document);
 }
 change(document:Json){this.set('UPDATE documents SET customer = ?, date = ?, payload = ? WHERE number = ?',document.party,document.date,JSON.stringify(document),document.number)}
 /** What happened, for the activity report and the alerts. */
 log(type:string,document:Json,person='',details:string[][]=[]){
  this.set('INSERT INTO events (time,date,site,type,kind,number,party,amount,currency,user,person) VALUES (?,?,?,?,?,?,?,?,?,?,?)',this.now,today(),document.site,type,document.kind,document.number,document.party,document.total||document.amount||'',document.currency||'',this.user!.username,person);
  if(details.length)this.set('INSERT INTO changes (event,details) SELECT max(id), ? FROM events WHERE number = ?',JSON.stringify(details),document.number);
 }
 /** Who did what with a document and when, from the first to the last. Each is a line of its own, and nothing that comes later takes its place. */
 private history(r:Json):Json{
  this.seeing(r.kind);const document=this.load(r.number,r.kind);this.mineOnly(document);if(r.kind==='order')this.atTill(document);const names=new Map(this.rows('SELECT username,name FROM users').map(row=>[row.username,row.name]));
  return {number:document.number,events:this.rows('SELECT events.id,time,date,type,user,details FROM events LEFT JOIN changes ON changes.event = events.id WHERE number = ? AND kind = ? ORDER BY events.id',document.number,document.kind).map(({details,...row})=>({...row,name:names.get(row.user)||'',changes:details?JSON.parse(details as string):[]}))};
 }
 /** What a change did to a document: what it is called, what it was and what it is now. */
 private traced(before:Json,after:Json):string[][]{
  const found:string[][]=[],put=(label:string,was:unknown,now:unknown)=>{const [a,b]=[was,now].map(one=>one===true?'Yes':one===false||one===undefined||one===null?'':String(one));if(a!==b)found.push([label,a,b])},of=(line:Json)=>`${line.product}, ${line.quantity}`;
  for(const [key,label] of Object.entries(TRACED))put(label,before[key],after[key]);
  for(const [key,label] of ((flow as Json).more[after.kind]||[]) as string[][])put(label,before.more?.[key],after.more?.[key]);
  for(let at=0;at<Math.max(before.lines?.length||0,after.lines?.length||0);at++){const [a,b]=[before.lines[at],after.lines[at]],name=`Line ${at+1}`;if(!a||!b){put(name,a&&of(a),b&&of(b));continue}for(const [key,label] of Object.entries(TRACED_LINE))put(`${name}, ${label}`,a[key],b[key])}
  return found;
 }
 private lines(given:unknown,most=200):Json[]{return Array.isArray(given)&&given.length>0&&given.length<=most?given.map((line,at)=>object(line,`Line ${at+1}`)):no(`Enter between 1 and ${most} lines`)}
 private create(kind:string,r:Json):Json{
  const {side:name,role}=kinds[kind],side=sides[name];
  if(r.number&&!['first','order','count'].includes(role))no('This document cannot be changed');if(role==='count')return r.number?this.countSave(r):this.countStart(r);
  if(role==='till')return this.tillStart(r);if(role==='spend')return this.spend(r);
  switch(role){
   case 'first':return this.first(kind,side,r);case 'order':return this.order(kind,side,r);case 'move':return this.move(kind,side,r);case 'back':return this.back(kind,side,r);
   case 'bill':return this.bill(kind,side,r);case 'credit':return this.credit(kind,side,r);case 'pay':return this.pay(kind,side,r);
  }
  return this.adjust(kind,r);
 }
 /** The unit a line is counted in: the unit the stock is kept in, or a box of them. */
 private packed(product:Json,line:Json,at:string):{pack:string;unit:string;size:number}{
  const pack=line.pack||'unit';if(!['unit','box'].includes(pack)||pack==='box'&&!product.boxUnit)no(`${at}: ${product.code} is not sold in boxes`);
  return {pack,unit:pack==='box'?product.boxUnit:product.unit,size:pack==='box'?product.boxSize:1};
 }
 /** Lines with products, quantities, prices and taxes, as typed. Selling below the price of the product takes the right to approve discounts. */
 private typed(side:Json,party:Json,given:unknown,date:string,rate:string,agreed=false):Json[]{
  const free=side.party==='Supplier'||agreed||this.can('discounts.validate'),lists=free?[]:this.lists(date);
  return this.lines(given).map((line,index)=>{
   const at=`Line ${index+1}`,product=this.active('products',line.product),sample=line.sample===true&&side.party==='Customer',quantity=money(line.quantity,`${at} quantity`),gross=sample?ZERO:money(line.grossPrice,`${at} price`),discount=sample?ZERO:money(line.discount||'0',`${at} discount`),packed=this.packed(product,line,at);
   if(quantity<=ZERO||gross<ZERO||discount<ZERO||discount>HUNDRED)no(`${at}: quantity must be above 0, price 0 or more, discount 0 to 100`);
   if(sample&&packed.pack==='box')no(`${at}: samples are given by the unit, not by the box`);
   if(!free&&!sample){
    const least=divide(this.listed(lists,party.code,product,packed.pack,packed.size,quantity)*UNIT,saved(rate));
    if(discount||gross<least)no(`${at}: the price of ${product.code} is ${text(least)}. ${this.company!.posting===BY_HAND?'Ask for a discount on the invoice, so that it can be approved.':'Ask for a discount on the order, so that it can be approved.'}`);
   }
   pieces(packed,quantity,at);
   return priced({product:product.code,description:product.name,...packed,sample,quantity:'',grossPrice:text(gross),discount:text(discount),netPrice:text(divide(gross*(HUNDRED-discount),HUNDRED)),amount:'',...this.taxFor(party,product,date),taxAmount:''},quantity);
  });
 }
 /** Keeps a new document, or the changes to one that is there. */
 private keep(kind:string,party:string,r:Json,rest:Json,start:Json,site=''):Json{
  if(!r.number)return this.make(kind,site||this.place(r),party,r,{...rest,...start});
  const before=this.load(r.number,kind),document={...before,party,date:day(r.date),reference:words(r.reference,'Reference',60),...rest,...this.more(kind,r,before),changedBy:this.user!.username};this.change(document);this.log('Changed',document,'',this.traced(before,document));return this.named(document);
 }
 /** The currency of a quote or order, and its rate. A document keeps the rate it was made with, unless its own date or currency is changed. */
 private pricedIn(r:Json,kind:string,date:string,source:Json|null=null):{currency:string;rate:string}{
  const currency=source?.currency||r.currency||this.company!.currency,before=r.number?this.load(r.number,kind):null;
  return {currency,rate:before&&before.currency===currency&&before.date===date?before.rate:this.rateFor(currency,date)};
 }
 // Quote, order, delivery, invoice, payment; and the same on the purchasing side.
 private first(kind:string,side:Json,r:Json):Json{
  if(r.number){const before=this.load(r.number,kind);if(before.order)no(`${kinds[kind].title} ${before.number} is already ordered by ${before.order}`);if(before.closed)no(`${kinds[kind].title} ${before.number} is closed`)}
  if(kind==='request'){
   const lines=this.lines(r.lines).map((line,index)=>{const product=this.active('products',line.product),quantity=money(line.quantity,`Line ${index+1} quantity`);if(quantity<=ZERO)no(`Line ${index+1}: quantity must be above 0`);const packed=this.packed(product,line,`Line ${index+1}`);pieces(packed,quantity,`Line ${index+1}`);return {product:product.code,description:product.name,...packed,quantity:text(quantity)}});
   return this.keep(kind,'',r,{lines},{order:'',closed:false});
  }
  const party=this.active(side.parties,r.party),date=day(r.date),valid=dateOf(r.valid,'Validity date');if(valid&&valid<date)no('The validity date is before the quote date');
  const moneyIn=this.pricedIn(r,kind,date),lines=this.typed(side,party,r.lines,date,moneyIn.rate);return this.keep(kind,party.code,r,{valid,...moneyIn,lines,...sums(lines)},{order:''});
 }
 /** A Normal order is delivered and its deliveries are invoiced. A Direct invoicing order is invoiced and not delivered. */
 private order(kind:string,side:Json,r:Json):Json{
  if(kind==='porder'){const head=this.company!.headOffice,before=r.number?this.load(r.number,kind):null;if(before?before.from:head&&(r.first?this.load(r.first,side.first).site:this.place(r))!==head)return this.branchOrder(kind,side,r,before)}
  const name=kinds[kind].title,category=kind==='order'?r.category:NORMAL,source=r.first?this.load(r.first,side.first):null;if(category!==NORMAL&&category!==DIRECT)no('Choose the order category');
  if(source?.order)no(`${kinds[side.first].title} ${source.number} is already ordered by ${source.order}`);if(source?.closed)no(`${kinds[side.first].title} ${source.number} is closed`);
  if(r.number){const before=this.load(r.number,kind);if(source)no('The order is there already');if(before.closed||this.follows(side,before.number))no(`${name} ${before.number} is closed or has other documents`)}
  const party=this.active(side.parties,source?.party||r.party),follows=kind==='order'?source:null,date=day(r.date),moneyIn=this.pricedIn(r,kind,date,follows),lines=this.typed(side,party,follows?follows.lines:r.lines,date,moneyIn.rate,!!follows);
  if(category===DIRECT)for(const line of lines)if(this.record('products',line.product)!.stock)no(`Product ${line.product} is managed in stock, so it needs a delivery and not direct invoicing`);
  if(kind==='order'&&party.credit==='Blocked')no(`Customer ${party.code} is blocked, so nothing can be sold to them`);
  const channel=kind==='order'?{channel:this.channel(r,party)}:{};
  const before=r.number?this.load(r.number,kind):null,own=party.terms??'',usual=before?.party===party.code?before!.terms??'':own,terms=this.optional(r.terms===undefined?usual:r.terms,'Payment term');
  if(terms!==usual){if(terms)this.active('terms',terms);if(kind==='order'&&terms!==own)this.need('credit.modify')}
  const order=this.keep(kind,party.code,r,{...moneyIn,category,...channel,terms,lines:lines.map(line=>({...line,delivered:text(ZERO)})),...sums(lines)},{first:source?source.number:'',reduced:text(ZERO),paid:text(ZERO),bill:'',closed:false},source?.site||'');
  if(lines.some(line=>line.sample))this.log('Samples',order);
  if(source){source.order=order.number;this.change(source)}return order;
 }
 /** Who sells: the cashier, to a customer who pays before the goods leave, or the branch, to one with an authorised credit. A manager chooses; for everyone else it follows from the customer. */
 private channel(r:Json,party:Json):string{
  const usual=saved(party.limit||'0')>ZERO?CREDIT_SALE:CASH_SALE,asked=r.channel===undefined?usual:r.channel;if(![CASH_SALE,CREDIT_SALE].includes(asked))no('Choose the order type');
  if(asked===CREDIT_SALE&&usual!==CREDIT_SALE)no(`Customer ${party.code} has no authorised credit, so the order is paid at the cashier before the goods leave`);if(asked!==usual&&!access.managers.roles.includes(this.user!.role)&&!(r.number&&this.load(r.number,'order').channel===asked))no('Only a manager chooses the order type',403);return asked;
 }
 /** An order from before there were two types follows its customer. */
 private channelOf(order:Json):string{return order.channel||(saved(this.record('customers',order.party)?.limit||'0')>ZERO?CREDIT_SALE:CASH_SALE)}
 /** Whoever takes payments and does nothing else with orders sees only those of customers who pay first. */
 tillOnly():boolean{return this.can('payments.create')&&!this.can('orders.create')&&!this.can('payments.post')}
 seen(order:Json):boolean{return !this.tillOnly()||this.channelOf(order)===CASH_SALE}
 atTill(order:Json){if(!this.seen(order))no(`Order ${order.number} is not paid at the cashier`,403)}
 private paidFor(order:Json):bigint{return this.rows("SELECT payload FROM documents WHERE kind = 'payment' AND customer = ?",order.party).map(row=>JSON.parse(row.payload)).filter(d=>d.order===order.number&&d.posted).reduce((sum:bigint,d:Json)=>sum+(d.refund?-saved(d.amount):saved(d.amount)),ZERO)}
 /** The warehouse sees an order once its goods may leave: on credit at once, else when it is paid in full and the payments are posted. */
 private released(order:Json):boolean{return !waits(order)&&(saved(this.record('customers',order.party)?.limit||'0')>ZERO&&this.channelOf(order)===CREDIT_SALE||saved(order.total)-saved(order.reduced)<=this.paidFor(order))}
 /** A branch orders from the head office and not from a supplier: no prices, no invoice and no payment. The head office sends the goods with a stock transfer. */
 private branchOrder(kind:string,side:Json,r:Json,before:Json|null):Json{
  const name=kinds[kind].title,source=r.first?this.load(r.first,side.first):null,nil=text(ZERO),from=before?before.from:this.active('sites',this.company!.headOffice).code;
  if(source?.order)no(`${kinds[side.first].title} ${source.number} is already ordered by ${source.order}`);if(source?.closed)no(`${kinds[side.first].title} ${source.number} is closed`);
  if(before){if(source)no('The order is there already');this.byBranch(before);if(before.closed||this.follows(side,before.number))no(`${name} ${before.number} is closed or has other documents`)}
  const lines=this.lines(r.lines).map((line,index)=>{
   const at=`Line ${index+1}`,product=this.active('products',line.product),quantity=money(line.quantity,`${at} quantity`);if(!product.stock)no(`Product ${product.code} is not managed in stock, so the head office cannot send it`);if(quantity<=ZERO)no(`${at}: quantity must be above 0`);
   const packed=this.packed(product,line,at);pieces(packed,quantity,at);return {product:product.code,description:product.name,...packed,sample:false,quantity:text(quantity),grossPrice:nil,discount:nil,netPrice:nil,amount:nil,tax:'',rate:nil,taxAmount:nil,delivered:nil};
  });
  const order=this.keep(kind,'',r,{from,currency:this.company!.currency,rate:text(UNIT),category:BRANCH,terms:'',lines,net:nil,tax:nil,total:nil},{first:source?source.number:'',reduced:nil,paid:nil,bill:'',closed:false},source?.site||'');
  if(!before)this.log('Branch order',{...order,site:from,party:order.site,total:'',currency:''});if(source){source.order=order.number;this.change(source)}return order;
 }
 private byBranch(order:Json){if(!this.mine().includes(order.site))no('Only the branch that ordered can change its order',403)}
 private follows(side:Json,order:string){return [side.move,side.pay,side.bill,'transfer'].some(kind=>this.every(kind).some(document=>document.order===order))}
 /** Takes the wanted quantities from the lines of the document they come from. */
 private taken(source:Json,given:unknown,done:'delivered'|'returned'|'credited'):{at:number;line:Json;quantity:bigint;given:Json}[]{
  const seen=new Set<number>();
  return this.lines(given).map(wanted=>{
   const at=wanted.line,line=Number.isInteger(at)?source.lines[at-1]:undefined;if(at<1||!line||seen.has(at))return no('Unknown line');seen.add(at);
   const quantity=money(wanted.quantity,`Line ${at} quantity`),left=saved(line.quantity)-saved(line[done]);
   if(quantity<=ZERO)no(`Line ${at}: quantity must be above 0`);if(quantity>left)no(`Line ${at}: only ${text(left)} left`);pieces(line as any,quantity,`Line ${at}`);
   add(line,done,quantity);return {at,line,quantity,given:wanted};
  });
 }
 /** A delivery or a receipt. A receipt moves the stock at once, a delivery when it is validated. */
 private move(kind:string,side:Json,r:Json):Json{
  const order=this.load(r.order,side.order);if(order.category===DIRECT)no(`Order ${order.number} is for direct invoicing: it is invoiced, not delivered`);if(order.from)no(`Order ${order.number} is for the head office: its goods arrive with a stock transfer`);if(order.closed)no(`${kinds[side.order].title} ${order.number} is closed`);
  const lines=this.taken(order,r.lines,'delivered').map(({at,line,quantity,given})=>{
   const {product,description,pack,unit,size,sample}=line,made={line:at,product,description,pack,unit,size,sample,quantity:text(quantity),returned:text(ZERO),deducted:text(ZERO),lots:[] as Json[],unitCost:text(ZERO)};
   return kind==='receipt'?{...made,lots:this.batch(this.record('products',product)!,given,quantity*BigInt(size),`Line ${at}`),unitCost:text(divide(own(saved(line.netPrice),order.rate),BigInt(size)))}:made;
  });
  this.change(order);if(kind==='delivery')this.allowed(order.party,order);const made=this.make(kind,order.site,order.party,r,{order:order.number,validated:kind==='receipt',...(kind==='delivery'?{printed:false}:{}),bill:'',lines});return made.validated?this.moved(made,1):this.company!.posting===BY_HAND?made:this.validate(made.number);
 }
 // Customer credit
 /** What a customer owes for what was delivered or invoiced, with the journals entered by hand, and what is ordered and still to come; in the company's currency. */
 creditOf(customer:string):[bigint,bigint]{
  let used=ZERO,coming=ZERO;
  for(const row of this.rows("SELECT payload FROM documents WHERE kind = 'order' AND customer = ?",customer)){
   const order=JSON.parse(row.payload),left:bigint=order.category===DIRECT?(order.bill?ZERO:saved(order.total)):order.closed?ZERO:order.lines.reduce((sum:bigint,line:Json)=>sum+worth(line,saved(line.quantity)-saved(line.delivered)),ZERO);
   used+=own(this.balance(order)-left,order.rate);coming+=own(left,order.rate);
  }
  const {supplierAccount,customerAccount}=this.company!,other=supplierAccount!==customerAccount&&this.record('suppliers',customer)?supplierAccount:'';
  for(const row of this.rows("SELECT debit,credit FROM entries WHERE customer = ? AND source = '' AND account <> ?",customer,other))used+=saved(row.debit)-saved(row.credit);return [used,coming];
 }
 /** Goods leave only for a customer with an authorised credit, and within it if it is controlled. Without one the order is paid in full first, by payments that are posted. */
 private allowed(customer:string,goods?:Json){
  const found=this.record('customers',customer)!;if(found.credit==='Blocked')no(`Customer ${customer} is blocked, so nothing can be delivered to them`);
  if(found.credit==='Controlled'&&this.creditOf(customer)[0]>saved(found.limit))no(`Customer ${customer} is over the authorised credit. A payment, or a higher credit, is needed first.`);
  if(goods)this.settled(goods);if(goods&&!this.released(goods))no(`Order ${goods.number} is not paid in full, and ${saved(found.limit)>ZERO?'it is an order for the cashier':`customer ${customer} has no authorised credit`}. Its payments must be made and posted before the goods leave.`);
 }
 /** Said when an order is made, as its goods will wait. */
 private over(customer:string):string{
  const found=this.record('customers',customer)!;if(found.credit!=='Controlled')return '';const [used,coming]=this.creditOf(customer);
  return used+coming>saved(found.limit)?`With this order ${found.name} goes over the authorised credit, so not everything can be delivered before a payment.`:'';
 }
 /** Loaded again, because what a person is shown leaves out what they may not see. */
 private moved(document:Json,way:1|-1):Json{this.shift(this.load(document.number,document.kind),way);return document}
 private validate(number:unknown):Json{
  const delivery=this.load(number,'delivery');if(delivery.validated)no(`Delivery ${delivery.number} is already validated`);
  this.stillOpen(delivery.date);this.allowed(delivery.party,this.load(delivery.order,'order'));delivery.validated=true;delivery.validatedBy=this.user!.username;
  this.send(delivery,delivery.lines.map(()=>''),true);this.log('Validated',delivery);return this.named(delivery);
 }
 /** Whoever may create invoices and not view them, as the warehouse, sees the ones they made and no sales figures. */
 private ownBills():boolean{return this.can('invoices.create')&&!this.can('invoices.view')}
 private seeing(name:unknown){const kind=this.kind(name);if(!(name==='invoice'&&this.ownBills()))this.need(`${kind.key}.view`)}
 private mineOnly(document:Json){if(document.kind==='invoice'&&this.ownBills()&&document.createdBy!==this.user!.username)no('This is the invoice of someone else',403)}
 /** With deliveries and invoices posted at once the delivery note is printed first and invoiced after. One from before this rule has nothing about printing. */
 private unprinted(delivery:Json):boolean{return delivery.printed===false&&this.company!.posting!==BY_HAND}
 private printed(number:unknown):Json{
  const delivery=this.load(number,'delivery');if(!delivery.validated)no(`Delivery ${delivery.number} is not validated yet`);
  if(delivery.printed!==true){delivery.printed=true;this.change(delivery)}this.log('Printed',delivery);return this.named(delivery);
 }
 /** Before the delivery is invoiced a return lowers what will be invoiced; after it, a credit memo is needed. */
 private back(kind:string,side:Json,r:Json):Json{
  const move=this.load(r.move,side.move),name=kinds[side.move].title;if(!move.validated)no(`${name} ${move.number} is not validated yet`);
  const order=this.load(move.order,side.order),deducted=!move.bill,updated=flag(r.updateOrder);if(updated&&(!deducted||order.closed))no(`The order can only be updated while it is open and the ${name.toLowerCase()} is not invoiced`);
  let value=ZERO;const lines=this.taken(move,r.lines,'returned').map(({at,line,quantity,given})=>{
   const ordered=order.lines[line.line-1];if(deducted)add(line,'deducted',quantity);if(updated)add(ordered,'delivered',-quantity);value+=worth(ordered,quantity);
   return {line:at,product:line.product,description:line.description,pack:line.pack,unit:line.unit,size:line.size,quantity:text(quantity),lots:this.again(line,quantity*BigInt(line.size)),unitCost:line.unitCost,reason:words(given.reason,`Line ${at} return reason`,200,true)};
  });
  if(deducted&&!updated)add(order,'reduced',value);
  this.change(order);this.change(move);const made=this.make(kind,move.site,move.party,r,{move:move.number,order:order.number,deducted,updated,credit:'',lines});return this.moved(made,kind==='return'?1:-1);
 }
 /** Closes what is left on an order: it will not be delivered, nor paid. */
 private close(kind:string,number:unknown):Json{
  const order=this.load(number,kind),name=kinds[kind].title;if(order.closed)no(`${name} ${order.number} is already closed`);
  if(kind==='request'){if(order.order)no(`${name} ${order.number} is already ordered by ${order.order}`);order.closed=true;order.closedBy=this.user!.username;this.change(order);this.log('Closed',order);return this.named(order)}
  if(order.category===DIRECT)no('An order for direct invoicing is not closed');
  let left=false;for(const line of order.lines){const quantity=saved(line.quantity)-saved(line.delivered);if(quantity>ZERO){left=true;add(order,'reduced',worth(line,quantity))}}
  if(!left)no(`Nothing is left on ${order.number}`);order.closed=true;order.closedBy=this.user!.username;this.change(order);this.log('Closed',order);return this.named(order);
 }
 balance(order:Json):bigint{return saved(order.total)-saved(order.reduced)-saved(order.paid)}
 // Cash registers: each cashier has one open at a branch. What was counted when it closed is what the next one starts with
 private tillOf(site:string):Json|null{return this.stored("SELECT payload FROM documents WHERE kind = 'register' AND site = ? AND json_extract(payload,'$.createdBy') = ? AND json_extract(payload,'$.state') = 'Open'",site,this.user!.username)}
 tills():Json{return Object.fromEntries(this.mine().flatMap(site=>{const open=this.tillOf(site);return open?[[site,{number:open.number,cash:open.closing}]]:[]}))}
 private tillLast(site:string):Json|null{return this.stored("SELECT payload FROM documents WHERE kind = 'register' AND site = ? AND json_extract(payload,'$.createdBy') = ? AND json_extract(payload,'$.state') = 'Closed' ORDER BY id DESC LIMIT 1",site,this.user!.username)}
 /** The first register of a cashier starts with money that came from somewhere: from the bank, with its own entry, or it is in the cash account already. */
 private tillStart(r:Json):Json{
  const site=this.place(r),open=this.tillOf(site),last=this.tillLast(site),opening=last?saved(last.counted):money(r.opening||'0','Opening balance');if(open)no(`Your cash register ${open.number} is still open at ${site}`);if(opening<ZERO)no('The opening balance must be 0 or more');
  const first=!last&&opening>ZERO,openedFrom=first?String(r.openedFrom??''):'',description=words(r.description,'Description',200,first);if(first&&!OPENED.includes(openedFrom))no('Choose where the opening balance came from');
  const bank=openedFrom===OPENED[0]?this.method({...r,method:OPENED[0]},site).bankAccount:'';
  const made=this.make('register',site,'',{...r,date:today()},{description,openedFrom,...(bank?{bankAccount:bank}:{}),entry:'',state:'Open',opening:text(opening),revenue:text(ZERO),expense:text(ZERO),closing:text(opening),counted:'',difference:'',note:'',closedBy:'',closedOn:''});if(openedFrom!==OPENED[0])return made;
  const till=this.load(made.number,'register'),account=(key:string)=>this.company![key]||no(`Enter the ${ACCOUNTS[key].toLowerCase()} in the company profile first`);till.entry=this.number('entry',site);
  this.post(till.entry,till.date,`Opening balance, ${description}`,till.number,site,[[account('cashAccount'),'',opening],[bank||account('bankAccount'),'',-opening]]);this.change(till);return this.named(till);
 }
 private tillDone(r:Json):Json{
  const till=this.load(r.number,'register'),counted=money(r.counted,'Counted amount');this.need(till.createdBy===this.user!.username?'registers.create':'registers.modify');
  if(till.state!=='Open')no(`Cash register ${till.number} is already closed`);if(counted<ZERO)no('The counted amount must be 0 or more');
  const difference=counted-saved(till.closing);Object.assign(till,{state:'Closed',counted:text(counted),difference:text(difference),note:words(r.note,'Reason for the difference',200,difference!==ZERO),closedBy:this.user!.username,closedOn:today()});
  this.change(till);this.log('Closed',till);return this.named(till);
 }
 /** How it is paid and, for cash, the open register it goes through. */
 private method(r:Json,site:string):{method:string;register:string;bankAccount?:string}{
  const method=r.method===undefined?'Bank transfer':r.method;if(!METHODS.includes(method))no('Choose how it is paid');
  if(method!=='Cash'){
   const from=this.banks(method).map(one=>one.code),given=words(r.bankAccount,'Bank',20).toUpperCase();if(given&&!from.includes(given))no(`${given} is not a bank or POS machine for this way of paying`);if(!given&&from.length>1)no('Choose the bank or the POS machine');
   const picked=given||from[0]||'';return {method,register:'',...(picked&&picked!==this.company!.bankAccount?{bankAccount:picked}:{})};
  }
  const till=this.tillOf(site);if(!till)return no(`Open your cash register at ${site} first`);if(day(r.date)<till.date)no(`The date is before cash register ${till.number} was opened`);return {method,register:till.number};
 }
 /** Puts cash in the register, or takes it out when below 0. */
 private cash(number:string,amount:bigint,back=false){
  const till=this.stored('SELECT payload FROM documents WHERE number = ?',number)!;if(till.state!=='Open')no(`Cash register ${number} is closed`);
  if(back)add(till,amount<ZERO?'revenue':'expense',amount<ZERO?amount:-amount);else add(till,amount<ZERO?'expense':'revenue',amount<ZERO?-amount:amount);
  add(till,'closing',amount);if(saved(till.closing)<ZERO)no(`There is not enough cash in register ${number}`);this.change(till);
 }
 /** Everything that went through a register, with what was in it after each. */
 private through(till:Json):Json[]{
  let balance=saved(till.opening);
  return this.rows("SELECT payload FROM documents WHERE kind IN ('payment','ppayment','expense') AND site = ? AND json_extract(payload,'$.register') = ? ORDER BY id",till.site,till.number).map(row=>{
   const d=this.named(JSON.parse(row.payload)),worth=flowOf(d);balance+=worth;
   return {number:d.number,kind:d.kind,date:d.date,party:d.party,partyName:d.partyName,description:d.description||d.order,amount:d.amount,currency:d.currency,rate:d.rate,worth:text(worth),balance:text(balance),posted:d.posted};
  });
 }
 /** Money paid without a supplier: a cost, or cash that is taken to the bank. */
 private spend(r:Json):Json{
  const site=this.place(r),account=this.typedAccount(this.active('accounts',r.account)),amount=money(r.amount,'Amount'),currency=r.currency||this.company!.currency,rate=this.rateFor(currency,day(r.date)),way=this.method(r,site);
  if(amount<=ZERO)no('Amount must be above 0');if(account.type!=='Expense'&&!(way.method==='Cash'&&this.banks(OPENED[0]).some(one=>one.code===account.code)))no('Choose an account of the type Expense');
  const made=this.make('expense',site,'',r,{account:account.code,accountName:account.name,description:words(r.description,'Description',200,true),currency,rate,amount:text(amount),...way,posted:false,entry:''});if(way.register)this.cash(way.register,flowOf(made));return made;
 }
 /** Paying a customer back is for those who may do the same with credit memos: the branch admin. */
 repay(kind:string,refund:unknown,action:string){if(kind==='payment'&&refund)this.need(`credits.${action}`)}
 pay(kind:string,side:Json,r:Json):Json{
  const refund=flag(r.refund);this.repay(kind,refund,'create');const order=this.load(r.order,side.order),amount=money(r.amount,'Amount'),balance=this.balance(order),most=refund?-balance:balance;if(kind==='payment'){this.atTill(order);this.settled(order)}
  if(amount<=ZERO)no('Amount must be above 0');if(amount>most)no(refund?`Only ${text(most>ZERO?most:ZERO)} was paid too much`:`Amount is above the order balance of ${text(most>ZERO?most:ZERO)}`);
  const way=this.method(r,order.site);add(order,'paid',refund?-amount:amount);this.change(order);
  const made=this.make(kind,order.site,order.party,r,{currency:order.currency,rate:order.rate,order:order.number,refund,amount:text(amount),...way,posted:false,entry:''});if(way.register)this.cash(way.register,flowOf(made));return made;
 }
 /** The lines of a delivery that are still to be invoiced, at the prices of its order. */
 private billed(move:Json,order:Json):Json[]{
  return move.lines.flatMap((line:Json,at:number)=>{const quantity=saved(line.quantity)-saved(line.deducted);return quantity>ZERO?[{...priced(order.lines[line.line-1],quantity),move:at+1,credited:text(ZERO),unitCost:line.unitCost}]:[]});
 }
 private bill(kind:string,side:Json,r:Json):Json{
  const move=r.move?this.load(r.move,side.move):null,order=this.load(move?move.order:r.order,side.order),source=move||order,name=kinds[source.kind].title;
  if(source.bill)no(`${name} ${source.number} is already invoiced by ${source.bill}`);
  if(move&&!move.validated)no(`${name} ${move.number} is not validated yet`);if(move&&this.unprinted(move))no(`${name} ${move.number} is not printed yet. Print it first, then it can be invoiced.`);
  if(!move)this.settled(order);if(!move&&order.category!==DIRECT)no(`${name} ${order.number} is invoiced from its ${kinds[side.move].title.toLowerCase()}`);
  const lines=move?this.billed(move,order):order.lines.map((line:Json)=>({...priced(line,saved(line.quantity)),move:0,credited:text(ZERO),unitCost:text(this.cost(this.record('products',line.product)!,order.site))}));if(!lines.length)no(`Everything on ${source.number} was returned`);
  const invoice=this.make(kind,order.site,order.party,r,{currency:order.currency,rate:order.rate,order:order.number,move:move?move.number:'',terms:order.terms??'',due:dueOf(day(r.date),this.record('terms',order.terms)),lines,...sums(lines),posted:false,entry:''});
  this.sold(this.load(invoice.number,kind));source.bill=invoice.number;this.change(source);if(kind==='invoice'&&!move)this.allowed(order.party);return kind==='invoice'&&this.company!.posting!==BY_HAND?this.postDocument(kind,invoice.number):invoice;
 }
 /** A credit memo on a return, or on an invoice. */
 private credit(kind:string,side:Json,r:Json):Json{
  const back=r.back?this.load(r.back,side.back):null,name=kinds[side.back].title;
  if(back?.credit)no(`${name} ${back.number} already has credit memo ${back.credit}`);if(back?.deducted)no(`${name} ${back.number} was taken off the invoice, so there is nothing to credit`);
  const invoice=this.load(back?this.load(back.move,side.move).bill:r.bill,side.bill);this.settled(invoice);const order=this.load(invoice.order,side.order);
  const wanted=back?back.lines.map((line:Json)=>({line:invoice.lines.findIndex((other:Json)=>other.move===line.line)+1,quantity:line.quantity})):r.lines;
  const lines=this.taken(invoice,wanted,'credited').map(({at,line:{credited:_,move:__,...line},quantity})=>({...priced(line,quantity),line:at,unitCost:back?line.unitCost:text(ZERO)}));this.change(invoice);
  const credit=this.make(kind,invoice.site,invoice.party,r,{currency:order.currency,rate:order.rate,order:order.number,back:back?back.number:'',bill:invoice.number,lines,...sums(lines),posted:false,entry:''});this.sold(this.load(credit.number,kind));
  if(back){back.credit=credit.number;this.change(back)}add(order,'reduced',saved(credit.total));this.change(order);return credit;
 }
 // A discount on an order or an invoice that is there: one person asks, another approves. Until then an order is not paid, delivered or invoiced.
 private settled(invoice:Json){if(waits(invoice))no(`${invoice.kind==='order'?'Order':'Invoice'} ${invoice.number} has a discount that waits for approval`)}
 private asking(r:Json):Json{const kind=r.kind===undefined?'invoice':r.kind;if(kind!=='order'&&kind!=='invoice')no('A discount goes on an order or an invoice');const found=this.load(r.number,kind);if(kind==='order')this.atTill(found);return found}
 private ask(r:Json):Json{
  const invoice=this.asking(r),percent=money(r.percent,'Discount'),what=invoice.kind==='order'?'Order':'Invoice';this.settled(invoice);
  if(what==='Order'){if(invoice.closed||invoice.bill||this.follows(sides.sale,invoice.number))no(`Order ${invoice.number} is closed or has other documents`)}
  else if(invoice.posted||invoice.lines.some((line:Json)=>saved(line.credited)))no(`Invoice ${invoice.number} is posted or credited: use a credit memo`);
  if(invoice.askedDiscount?.state==='Approved')no(`${what} ${invoice.number} already has a discount`);if(percent<=ZERO||percent>HUNDRED)no('The discount must be above 0 and at most 100');
  invoice.askedDiscount={percent:text(percent),reason:words(r.reason,'Reason',200,true),by:this.user!.username,date:today(),state:'Waiting',decidedBy:'',note:'',value:text(ZERO)};
  this.change(invoice);this.log('Discount asked',invoice);return this.named(invoice);
 }
 private decide(r:Json):Json{
  const invoice=this.asking(r),was=this.load(r.number,invoice.kind),asked=invoice.askedDiscount;if(!asked||asked.state!=='Waiting')no(`${invoice.kind==='order'?'Order':'Invoice'} ${invoice.number} has no discount that waits for approval`);
  if(asked.by===this.user!.username&&this.user!.role!==ADMIN)no('Someone else must approve the discount you asked for',403);
  const approved=flag(r.approve);Object.assign(asked,{state:approved?'Approved':'Refused',decidedBy:this.user!.username,note:words(r.note,'Note',200)});
  if(approved&&invoice.kind==='order'){
   const before=saved(invoice.total),left=HUNDRED-saved(asked.percent);invoice.lines=invoice.lines.map((line:Json)=>{const discount=HUNDRED-divide((HUNDRED-saved(line.discount))*left,HUNDRED);return line.sample?line:{...priced({...line,discount:text(discount),netPrice:text(divide(saved(line.grossPrice)*(HUNDRED-discount),HUNDRED))},saved(line.quantity)),delivered:line.delivered}});Object.assign(invoice,sums(invoice.lines));asked.value=text(before-saved(invoice.total));
  }else if(approved){
   const before=saved(invoice.total);invoice.lines=invoice.lines.map((line:Json)=>priced({...line,netPrice:text(divide(saved(line.netPrice)*(HUNDRED-saved(asked.percent)),HUNDRED))},saved(line.quantity)));Object.assign(invoice,sums(invoice.lines));
   asked.value=text(before-saved(invoice.total));const order=this.load(invoice.order,'order');add(order,'reduced',saved(asked.value));this.change(order);this.sold(invoice);
  }
  this.change(invoice);this.log(approved?'Discount approved':'Discount refused',invoice,asked.by,this.traced(was,invoice));return this.named(invoice);
 }
 /** The lines of an invoice or credit memo in the company's currency, for the figures. A credit memo without a return is money only. */
 private sold(document:Json){
  this.set('DELETE FROM sales WHERE number = ?',document.number);if(!['invoice','credit'].includes(document.kind))return;
  const billed=document.kind==='invoice',way=BigInt(billed?1:document.back?-1:0);
  document.lines.forEach((line:Json,at:number)=>{const quantity=saved(line.quantity)*BigInt(line.size)*way;
   this.set('INSERT INTO sales VALUES (?,?,?,?,?,?,?,?,?,?)',document.number,at+1,document.kind,document.date,document.site,line.product,document.party,quantity,own(saved(line.amount),document.rate)*BigInt(billed?1:-1),divide(quantity*saved(line.unitCost),UNIT))});
 }
 /** Makes the accounting entry. After this the document stays as it is. */
 postDocument(kind:string,number:unknown):Json{
  const document=this.load(number,kind),{role}=kinds[kind],side=sides[kinds[kind].side],from=document.method==='Cash'?'cashAccount':'bankAccount';this.repay(kind,document.refund,'post');if(document.posted)no(`${document.number} is already posted`);this.settled(document);
  const net=role==='pay'?ZERO:own(saved(document.net),document.rate),tax=role==='pay'?ZERO:own(saved(document.tax),document.rate),paid=role==='pay'?own(saved(document.amount),document.rate):ZERO;
  const account=(key:string)=>this.company![key]||no(`Enter the ${ACCOUNTS[key].toLowerCase()} in the company profile first`),at=document.currency===this.company!.currency?'':` (${document.currency} at ${document.rate})`;
  if(role==='spend'){
   const paid=own(saved(document.amount),document.rate);Object.assign(document,{posted:true,postedBy:this.user!.username,entry:this.number('entry',document.site)});
   this.post(document.entry,document.date,document.description+at,document.number,document.site,[[document.account,'',paid],[document.bankAccount||account(from),'',-paid]]);this.change(document);this.log('Posted',document);return this.named(document);
  }
  const minus=(side.party==='Supplier')!==(role==='credit'||document.refund===true),lines:[string,string,bigint][]=role==='pay'?[[document.bankAccount||account(from),'',paid],[account(side.control),document.party,-paid]]
   :[[account(side.control),document.party,net+tax],[account(side.trade),'',-net],...(tax?[[account(side.tax),'',-tax] as [string,string,bigint]]:[])];
  document.posted=true;document.postedBy=this.user!.username;document.entry=role==='pay'?this.number('entry',document.site):document.number;
  this.post(document.entry,document.date,`${document.refund?'Refund':kinds[kind].title} for ${document.order}${at}`,document.number,document.site,lines.map(([account,party,amount])=>[account,party,minus?-amount:amount]));
  this.change(document);this.log('Posted',document);if(kind==='invoice')this.tell(document);return this.named(document);
 }
 /** Above 0 is a debit, below it a credit. */
 private post(number:string,date:string,description:string,source:string,site:string,lines:[string,string,bigint,/** Its own description, or that of the journal. */string?][]){
  this.stillOpen(date);if(lines.reduce((sum,line)=>sum+line[2],ZERO)!==ZERO)no('Debit and credit are not equal');
  lines.filter(line=>line[2]!==ZERO).forEach(([account,party,amount,own],at)=>this.set('INSERT INTO entries (number,line,date,account,customer,debit,credit,currency,description,source,site) VALUES (?,?,?,?,?,?,?,?,?,?,?)',number,at+1,date,account,party,amount>ZERO?text(amount):'',amount<ZERO?text(-amount):'',this.company!.currency,own||description,source,site));
 }
 /** Takes back a document nothing else rests on. Its number is not used again. */
 remove(kind:string,number:unknown):Json{
  const d=this.load(number,kind),{role,title}=kinds[kind],side=sides[kinds[kind].side],name=`${title} ${d.number}`;this.repay(kind,d.refund,'delete');
  if(d.posted)no(`${name} is posted and cannot be deleted`);if(role!=='first'&&role!=='order')this.stillOpen(d.date);
  if(d.register)this.cash(d.register,-flowOf(d),true);
  if(role==='first'){if(d.order)no(`${name} is ordered by ${d.order}`)}else if(role==='spend'){/* Nothing rests on it */}
  else if(role==='order'){
   if(d.from)this.byBranch(d);if(this.follows(side,d.number))no(`${name} has other documents`);
   if(d.first){const first=this.load(d.first,side.first);first.order='';this.change(first)}
  }else{
   const order=this.load(d.order,side.order);
   if(role==='move'){
    if(kind==='delivery'&&d.validated)no(`${name} is validated and cannot be deleted`);if(d.bill)no(`${name} is invoiced by ${d.bill}`);if(order.closed)no(`${kinds[side.order].title} ${order.number} is closed`);
    if(this.every(side.back).some(back=>back.move===d.number))no(`${name} has a return`);
    for(const line of d.lines)add(order.lines[line.line-1],'delivered',-saved(line.quantity));if(kind==='receipt')this.shift(d,-1);
   }
   if(role==='pay')add(order,'paid',d.refund?saved(d.amount):-saved(d.amount));
   if(role==='back'){
    const move=this.load(d.move,side.move);if(d.credit)no(`${name} has credit memo ${d.credit}`);if(d.deducted&&move.bill)no(`${kinds[side.move].title} ${move.number} is invoiced by ${move.bill}`);if(d.updated&&order.closed)no(`${kinds[side.order].title} ${order.number} is closed`);
    for(const line of d.lines){
     const from=move.lines[line.line-1],ordered=order.lines[from.line-1],quantity=saved(line.quantity);for(const lot of line.lots)add(from.lots.find((held:Json)=>held.lot===lot.lot),'returned',-saved(lot.quantity));add(from,'returned',-quantity);if(d.deducted)add(from,'deducted',-quantity);
     if(d.updated){add(ordered,'delivered',quantity);if(saved(ordered.delivered)>saved(ordered.quantity))no(`The goods of ${name} were delivered again`)}else if(d.deducted)add(order,'reduced',-worth(ordered,quantity));
    }
    this.change(move);this.shift(d,kind==='return'?-1:1);
   }
   if(role==='bill'){
    if(d.askedDiscount)add(order,'reduced',-saved(d.askedDiscount.value));
    if(this.every(side.credit).some(credit=>credit.bill===d.number))no(`${name} has a credit memo`);
    if(d.move){if(this.every(side.back).some(back=>back.move===d.move&&!back.deducted))no(`Goods on ${name} were returned`);const move=this.load(d.move,side.move);move.bill='';this.change(move)}else order.bill='';
   }
   if(role==='credit'){
    const invoice=this.load(d.bill,side.bill);for(const line of d.lines)add(invoice.lines[line.line-1],'credited',-saved(line.quantity));this.change(invoice);
    if(d.back){const back=this.load(d.back,side.back);back.credit='';this.change(back)}add(order,'reduced',-saved(d.total));
   }
   this.change(order);
  }
  this.set('DELETE FROM documents WHERE number = ?',d.number);this.set('DELETE FROM sales WHERE number = ?',d.number);this.log('Deleted',d);return {deleted:d.number};
 }

 // Stock
 private onHand(product:string,site:string):bigint{return this.big('SELECT coalesce(sum(quantity), 0) AS n FROM stock WHERE product = ? AND site = ?',product,site)[0].n}
 /** What one unit cost on average at this branch, or the purchase price of the product until something was received. */
 cost(product:Json,site:string):bigint{const found=this.big('SELECT cost FROM costs WHERE product = ? AND site = ?',product.code,site)[0];return found?found.cost:saved(product.purchasePrice)}
 /** The batch goods arrive in. Goods with an expiry date must have both. */
 private batch(product:Json,given:Json,quantity:bigint,at:string):Json[]{
  if(!product.stock)return [];if(!product.expiry)return [{lot:'',expiry:'',quantity:text(quantity),returned:text(ZERO)}];
  const lot=words(given.lot,`${at} batch`,30,true).toUpperCase(),expiry=dateOf(given.expiry,`${at} expiry date`,true),same=this.row('SELECT expiry FROM stock WHERE product = ? AND lot = ? AND expiry <> ?',product.code,lot,expiry);
  if(same)no(`${at}: batch ${lot} already has the expiry date ${same.expiry}`);return [{lot,expiry,quantity:text(quantity),returned:text(ZERO)}];
 }
 /** The batches goods leave from: what expires first goes first, and customers get nothing that has expired. */
 private pick(product:Json,site:string,quantity:bigint,lot:string,sale:boolean):Json[]{
  if(!product.stock)return [];if(!product.expiry)return [{lot:'',expiry:'',quantity:text(quantity),returned:text(ZERO)}];
  const held=this.big("SELECT lot,expiry,quantity FROM stock WHERE product = ? AND site = ? AND quantity > 0 AND (? = '' OR lot = ?) ORDER BY expiry,lot",product.code,site,lot,lot),good=held.filter(row=>!sale||row.expiry>=today()),found:Json[]=[];let left=quantity;
  for(const row of good){const part=left<row.quantity?left:row.quantity;if(part>ZERO){found.push({lot:row.lot,expiry:row.expiry,quantity:text(part),returned:text(ZERO)});left-=part}}
  if(left>ZERO)no(`Product ${product.code}: only ${text(quantity-left)} ${product.unit} in stock at ${site}${good.length<held.length?' that has not expired':''}`);return found;
 }
 /** The batches goods come back to: those they went out of or came in with. */
 private again(line:Json,quantity:bigint):Json[]{
  const found:Json[]=[];let left=quantity;
  for(const lot of line.lots){const free=saved(lot.quantity)-saved(lot.returned),part=left<free?left:free;if(part>ZERO){add(lot,'returned',part);found.push({lot:lot.lot,expiry:lot.expiry,quantity:text(part),returned:text(ZERO)});left-=part}}
  return found;
 }
 /** Moves the goods of a document in (1) or out (-1), batch by batch, for the products that are managed in stock. */
 private shift(document:Json,way:1|-1){document.lines.forEach((_:Json,index:number)=>this.shiftLine(document,index,way))}
 /** Picks the batches of each line and takes them out before the next line picks, as lines can share a product. */
 private send(document:Json,lots:string[],sale:boolean){
  document.lines.forEach((line:Json,index:number)=>{
   const product=this.record('products',line.product)!;line.lots=this.pick(product,document.site,saved(line.quantity)*BigInt(line.size),lots[index],sale);line.unitCost=text(this.cost(product,document.site));this.shiftLine(document,index,-1);
  });
  this.change(document);
 }
 private shiftLine(document:Json,index:number,way:1|-1,place=''){
  const site=place||document.site,line=document.lines[index],product=this.record('products',line.product)!,counting=line.lots.length?this.row('SELECT number FROM counting WHERE product = ? AND site = ?',product.code,site):undefined;
  if(counting)no(`Product ${product.code} is being counted at ${site} (${counting.number}). Validate or release the count first.`);
  for(const lot of line.lots){
   const quantity=saved(lot.quantity)*BigInt(way),before=this.onHand(product.code,site),held=this.big('SELECT quantity FROM stock WHERE product = ? AND site = ? AND lot = ?',product.code,site,lot.lot)[0]?.quantity??ZERO,after=held+quantity;
   if(way<0&&after<ZERO&&!product.negative)no(`Product ${product.code}: only ${text(held)} ${product.unit} in stock at ${site}. This movement would make the stock negative.`);
   if(document.kind==='receipt'||document.kind==='preturn'||document.kind==='transfer'&&way>0){ // The average moves with what is bought or arrives from another branch, and with what goes back to the supplier
    const base=way>0&&before<ZERO?ZERO:before,value=base+quantity>ZERO?divide(base*this.cost(product,site)+quantity*saved(line.unitCost),base+quantity):ZERO;
    if(value>ZERO)this.set('INSERT INTO costs VALUES (?, ?, ?) ON CONFLICT(product, site) DO UPDATE SET cost = excluded.cost',product.code,site,value);
   }
   this.set('INSERT INTO stock VALUES (?, ?, ?, ?, ?) ON CONFLICT(product, site, lot) DO UPDATE SET quantity = excluded.quantity, expiry = excluded.expiry',product.code,site,lot.lot,lot.expiry,after);
   this.set('INSERT INTO movements (date,product,quantity,before,after,type,document,line,party,user,site,lot,expiry) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',document.date,product.code,text(quantity),text(before),text(before+quantity),kinds[document.kind].title,document.number,index+1,document.party,this.user!.username,site,lot.lot,lot.expiry);
  }
 }
 /** A miscellaneous receipt or issue, or a transfer that leaves one branch and arrives at another at once, with its batches and its cost. */
 private adjust(kind:string,r:Json):Json{
  const wanted:string[]=[],arriving=kind==='transfer',description=words(r.description,'Description',200,!arriving),source=arriving&&r.order?this.load(r.order,'porder'):null;
  if(source){if(!source.from)no(`Order ${source.number} is for a supplier, not for the head office`);if(source.closed)no(`${kinds.porder.title} ${source.number} is closed`)}
  const site=this.place(source?{site:source.from}:r),to=arriving?this.active('sites',source?source.site:r.to).code:'',given:Json[]=source?this.taken(source,r.lines,'delivered').map(({line,quantity,given})=>({product:line.product,pack:line.pack,unit:line.unit,size:line.size,quantity:text(quantity),lot:given.lot})):this.lines(r.lines);if(to===site)no('Choose another branch for the goods to go to');
  const lines=given.map((line,index)=>{
   const at=`Line ${index+1}`,product=this.active('products',line.product),quantity=money(line.quantity,`${at} quantity`);if(!product.stock)no(`Product ${product.code} is not managed in stock`);if(quantity<=ZERO)no(`${at}: quantity must be above 0`);
   const packed=source?{pack:line.pack,unit:line.unit,size:line.size}:this.packed(product,line,at),size=pieces(packed,quantity,at),lot=words(line.lot,`${at} batch`,30).toUpperCase();wanted.push(lot);
   return {product:product.code,description:product.name,...packed,quantity:text(quantity),lots:kind==='stockin'?this.batch(product,line,size,at):[]};
  });
  const made=this.make(kind,site,'',r,{...(arriving?{to}:{}),...(source?{order:source.number}:{}),description,lines});if(kind==='stockin')return this.moved(made,1);const out=this.load(made.number,kind);this.send(out,wanted,false);if(arriving)lines.forEach((_,index)=>this.shiftLine(out,index,1,to));if(source)this.change(source);return this.named(out);
 }

 // Stock counts: what should be there is listed, the goods stand still, and the differences go into the stock
 private countStart(r:Json):Json{
  const site=this.place(r),lines:Json[]=[],groups=new Map(this.all('categories').map(row=>[row.code,row.group])),wanted=(['group','category','brand','product'] as const).map(key=>[key,words(r[key],key[0].toUpperCase()+key.slice(1),20)] as const),held:Record<string,Json[]>={};
  for(const row of this.big('SELECT product,lot,expiry,quantity FROM stock WHERE site = ? AND quantity <> 0 ORDER BY product,expiry,lot',site))(held[row.product]??=[]).push(row);
  for(const p of this.all('products')){
   const values={group:groups.get(p.category),category:p.category,brand:p.brand,product:p.code};if(!p.stock||wanted.some(([key,value])=>value&&value!==values[key]))continue;
   const there=held[p.code]||(r.empty===true&&p.active&&!p.expiry?[{lot:'',expiry:'',quantity:ZERO}]:[]);
   for(const row of there)lines.push({product:p.code,description:p.name,unit:p.unit,lot:row.lot,expiry:row.expiry,stock:text(row.quantity),counted:'',variance:'',lots:[],unitCost:text(this.cost(p,site))});
  }
  if(!lines.length)no('There is nothing to count here');if(lines.length>COUNTED)no(`A count can have at most ${COUNTED} lines. Choose a category or a brand.`);
  const made=this.make('count',site,'',r,{description:words(r.description,'Description',200),state:'Open',lines});
  for(const product of new Set(lines.map(line=>line.product))){
   const other=this.row('SELECT number FROM counting WHERE product = ? AND site = ?',product,site);if(other)no(`Product ${product} is already being counted at ${site} (${other.number})`);this.set('INSERT INTO counting VALUES (?, ?, ?)',product,site,made.number);
  }
  return made;
 }
 private countOpen(number:unknown):Json{const found=this.load(number,'count');if(found.state!=='Open')no(`Stock count ${found.number} is already ${found.state.toLowerCase()}`);return found}
 /** Keeps what was counted so far. An empty quantity is not counted yet, and 0 means there is nothing. */
 private countSave(r:Json):Json{
  const found=this.countOpen(r.number);
  for(const given of this.lines(r.lines,COUNTED)){
   const at=given.line,line=Number.isInteger(at)?found.lines[at-1]:undefined;if(at<1||!line)return no('Unknown line');
   const typed=words(given.counted,`Line ${at} quantity`,30),amount=typed?money(typed,`Line ${at} quantity`):ZERO;if(amount<ZERO)no(`Line ${at}: quantity must be 0 or more`);
   line.counted=typed?text(amount):'';line.variance=typed?text(amount-saved(line.stock)):'';
  }
  found.changedBy=this.user!.username;this.change(found);this.log('Changed',found);return this.named(found);
 }
 private countDone(number:unknown):Json{
  const found=this.countOpen(number);this.stillOpen(found.date);const missing=found.lines.filter((line:Json)=>!line.counted).length;if(missing)no(`${missing} of ${found.lines.length} lines are not counted yet. Enter 0 where there is nothing.`);
  this.set('DELETE FROM counting WHERE number = ?',found.number);found.state='Validated';found.validatedBy=this.user!.username;
  found.lines.forEach((line:Json,index:number)=>{const variance=saved(line.variance);if(variance){line.lots=[{lot:line.lot,expiry:line.expiry,quantity:text(variance<ZERO?-variance:variance),returned:text(ZERO)}];this.shiftLine(found,index,variance>ZERO?1:-1)}});
  this.change(found);this.log('Validated',found);return this.named(found);
 }
 /** Gives the goods free again without changing the stock. */
 private release(number:unknown):Json{
  const found=this.countOpen(number);this.set('DELETE FROM counting WHERE number = ?',found.number);found.state='Released';found.changedBy=this.user!.username;this.change(found);this.log('Released',found);return this.named(found);
 }
 private movements(r:Json):Json{
  this.need('stock.view');const product=words(r.product,'Product',20).toUpperCase(),from=dateOf(r.from,'Start date'),to=dateOf(r.to,'End date')||'9999-12-31',lot=words(r.lot,'Batch',30).toUpperCase(),sites=this.scope(r),cost=this.can('margins.view'),where=`FROM movements WHERE (? = '' OR product = ?) AND (? = '' OR lot = ?)${r.blank===true?" AND lot = ''":''} AND date BETWEEN ? AND ? AND site IN (${marks(sites)})`,values=[product,product,lot,lot,from,to,...sites];
  return {total:this.row(`SELECT count(*) AS n ${where}`,...values)!.n,movements:this.rows(`SELECT date,product,quantity,before,after,type,document,line,party,user,site,lot,expiry,(SELECT kind FROM documents WHERE documents.number = movements.document) AS kind,(SELECT json_extract(payload,'$.order') FROM documents WHERE documents.number = movements.document) AS origin,(SELECT json_extract(payload,'$.lines['||(movements.line-1)||'].unitCost') FROM documents WHERE documents.number = movements.document) AS cost ${where} ORDER BY id ${r.oldest===true?'':'DESC '}LIMIT ?`,...values,LISTED).map(row=>({...row,origin:row.origin||'',cost:cost&&row.cost||''}))};
 }

 // Accounting periods: closed one after the other, and nothing is dated in a closed one
 private closed():string{return this.row("SELECT coalesce(max(until), '') AS d FROM periods")!.d}
 private stillOpen(date:string){const until=this.closed();if(date<=until)no(`The period to ${until} is closed. Use a later date.`)}
 /** The months of the fiscal year, from the first thing that was dated to today. */
 private months():[string,string][]{
  const first:string=this.row('SELECT min(d) AS d FROM (SELECT min(date) AS d FROM documents UNION ALL SELECT min(date) FROM entries UNION ALL SELECT min(date) FROM movements UNION ALL SELECT min(start) FROM periods)')!.d||today();
  const begins=Number(this.company!.fiscalYearStart.slice(0,2)),begin=(at:number,back=0)=>{const year=Math.floor(at/12),month=at%12;return iso(new Date(Date.UTC(year,month,Math.min(begins,lastDay(year,month))-back)))},found:[string,string][]=[];
  let at=Number(first.slice(0,4))*12+Number(first.slice(5,7))-1;if(begin(at)>first)at--;
  for(;begin(at)<=today();at++)found.push([begin(at),begin(at+1,1)]);return found;
 }
 private waiting(from:string,to:string):number{
  return this.row(`SELECT count(*) AS n FROM documents WHERE date BETWEEN ? AND ? AND (kind IN ('invoice','credit','payment','pinvoice','pcredit','ppayment','expense') AND json_extract(payload,'$.posted') = 0
   OR kind = 'delivery' AND json_extract(payload,'$.validated') = 0 OR kind IN ('count','register') AND json_extract(payload,'$.state') = 'Open')`,from,to)!.n;
 }
 private periods():Json{
  const done=new Map(this.rows('SELECT until,user,date FROM periods').map(row=>[row.until,row])),until=this.closed();
  return {periods:this.months().reverse().map(([from,to])=>({from,to,closed:to<=until,by:done.get(to)?.user||'',on:done.get(to)?.date||'',ended:to<today(),waiting:to<=until?0:this.waiting(from,to)}))};
 }
 private period(type:string,number:string):Json{this.log(type,{site:this.company!.site,kind:'period',number,party:''});return this.periods()}
 private closePeriod(r:Json):Json{
  const to=dateOf(r.to,'End date',true),until=this.closed(),next=this.months().find(one=>one[1]>until);if(!next)return no('There is no period to close');if(next[1]!==to)no(`Periods are closed in order. The next one ends on ${next[1]}.`);if(to>=today())no('This period has not ended yet');
  const waiting=this.waiting(...next);if(waiting)no(`${waiting} ${waiting===1?'document':'documents'} in this period must be posted, validated or deleted first`);
  this.set('INSERT INTO periods VALUES (?, ?, ?, ?)',to,next[0],this.user!.username,today());return this.period('Closed',to);
 }
 private openPeriod(r:Json):Json{const to=dateOf(r.to,'End date',true);if(to!==this.closed())no('Only the last closed period can be opened again');this.set('DELETE FROM periods WHERE until = ?',to);return this.period('Opened',to)}

 // Email: what to send is kept with the posting itself, and sent afterwards (lib/mail.ts, port/mail.py)
 private queue(site:string,number:string,recipient:string,subject:string,body:string){this.set("INSERT INTO mails (time,site,number,recipient,subject,body,state,tries,changed,error) VALUES (?,?,?,?,?,?,'Waiting',0,?,'')",this.now,site,number,recipient,subject,body,this.now)}
 /** One email for the people of the company, and one for the customer when that is chosen and there is an address. */
 private tell(invoice:Json){
  const set=this.company!.mail;if(!set?.on)return;const customer=this.record('customers',invoice.party)!,site=this.record('sites',invoice.site)!,date=(value:string)=>value.split('-').reverse().join('/'),name=this.company!.legalName;
  const lines=invoice.lines.map((line:Json)=>`${line.product}  ${line.description}: ${figure(line.quantity,0)} ${line.unit} x ${line.sample?'free sample':figure(line.netPrice)} = ${figure(line.amount)}`),facts=[`Invoice: ${invoice.number}`,`Date: ${date(invoice.date)}`,`Due date: ${date(invoice.due||invoice.date)}`,`Order: ${invoice.order}`];
  const sum=[`Total excluding tax: ${figure(invoice.net)}`,`Tax: ${figure(invoice.tax)}`,`Total including tax: ${figure(invoice.total)} ${invoice.currency}`];
  for(const one of set.copy.split(', ').filter(Boolean))this.queue(invoice.site,invoice.number,one,`Invoice ${invoice.number} posted: ${customer.name}, ${figure(invoice.total)} ${invoice.currency}`,[`${this.user!.name} posted an invoice at ${site.name}.`,'',`Customer: ${customer.name} (${customer.code})`,...facts,'',...lines,'',...sum].join('\n'));
  if(set.customers&&customer.email)this.queue(invoice.site,invoice.number,customer.email,`Invoice ${invoice.number} from ${name}`,[`Dear ${customer.name},`,'','Here are the details of your invoice.','',...facts,'',...lines,'',...sum,'',name].join('\n'));
 }
 private mailTest():Json{
  const set=this.company!.mail,to=set?.copy.split(', ')[0]||set?.from;if(!set?.on||!to)no('Switch the emails on and save the company profile first');
  this.queue(this.company!.site,'',to,`Test email from ${this.company!.name}`,'The emails of Tote work.');return {to};
 }
 private mails(r:Json):Json{
  this.need('mails.view');const sites=this.scope(r),where=`FROM mails WHERE site IN (${marks(sites)})`,set=this.company!.mail;
  return {on:!!set?.on,total:this.row(`SELECT count(*) AS n ${where}`,...sites)!.n,mails:this.rows(`SELECT id,time,site,number,recipient,subject,state,tries,error ${where} ORDER BY id DESC LIMIT ?`,...sites,LISTED).map(row=>({...row}))};
 }
 /** The currencies to ask the rate of; the asking itself is in lib/rates.ts, after the database is let go. */
 private rateCodes():Json{const codes=this.all('currencies').filter(one=>one.active).map(one=>one.code);if(!codes.length)no('No other currency is set up');return {own:this.company!.currency,codes}}
 /** The rate of a currency from today on. Documents that are there keep theirs. */
 private rateToday(r:Json):Json{
  const currency=this.active('currencies',r.currency),now=today();return this.saveRecord('currencies',{...currency,rates:[...currency.rates.filter((line:Json)=>line.from!==now),{from:now,rate:r.rate}]},false);
 }

 // Accounting
 private journal(r:Json):Json{
  const date=day(r.date),description=words(r.description,'Description',200,true),lines=this.lines(r.lines).map((line,index):[string,string,bigint,string]=>{
   const at=`Line ${index+1}`,account=this.active('accounts',line.account),debit=money(line.debit||'0',`${at} debit`),credit=money(line.credit||'0',`${at} credit`);
   if(debit<ZERO||credit<ZERO||(debit===ZERO)===(credit===ZERO))no(`${at}: enter a debit or a credit above 0`);
   const party=this.optional(line.party,'Customer or supplier');if(party&&!this.record('customers',party)&&!this.record('suppliers',party))no(`${at}: ${party} is not a customer or supplier`);return [account.code,party,debit-credit,words(line.description,`${at} description`,200)];
  });
  if(lines.length<2)no('A journal needs at least 2 lines');const site=this.place(r),number=this.number('entry',site);this.post(number,date,description,'',site,lines);return {number};
 }
 private range(r:Json,where:string,values:string[]):[string,string[]]{return [`FROM entries WHERE ${where} AND date BETWEEN ? AND ?`,[...values,dateOf(r.from,'Start date'),dateOf(r.to,'End date')||'9999-12-31']]}
 /** The matching ID of each entry line. The invoices, credit memos, payments and other journals of one order carry one ID, and every other journal has
  *  its own. Without a customer or supplier nothing is left open, as a journal is always balanced. IDs are counted over the whole company, in the order things were posted, so none is given twice. It is in capitals, with the date of the last
  *  line, once each account of a customer or supplier in it comes to nothing, and in small letters while something is open. */
 matches():Map<number,{match:string;matched:string}>{
  const groups=new Map<string,{at:number;left:Map<string,bigint>;date:string;last:string;lines:number[]}>(),found=new Map<number,{match:string;matched:string}>();let used=0;
  const letters=(at:number)=>{let name='';for(let left=at+702;/* The first is AAA: those of one and two letters are passed over */left>0;left=Math.floor((left-1)/26))name=String.fromCharCode(65+(left-1)%26)+name;return name};
  for(const row of this.rows("SELECT entries.id,entries.number,entries.date,account,entries.customer AS party,debit,credit,json_extract(documents.payload,'$.order') AS root FROM entries LEFT JOIN documents ON documents.number = entries.source ORDER BY entries.id")){
   const key=row.root||row.number;let group=groups.get(key);if(!group){group={at:++used,left:new Map(),date:'',last:'',lines:[]};groups.set(key,group)}group.lines.push(Number(row.id));if(row.date>group.last)group.last=row.date;
   if(row.party){const place=`${row.account}\n${row.party}`;group.left.set(place,(group.left.get(place)||ZERO)+saved(row.debit)-saved(row.credit));if(row.date>group.date)group.date=row.date}
  }
  for(const {at,left,date,last,lines} of groups.values()){const letter=letters(at),done=[...left.values()].every(one=>one===ZERO);for(const id of lines)found.set(id,done?{match:letter,matched:date||last}:{match:letter.toLowerCase(),matched:''})}
  return found;
 }
 private entries(r:Json):Json{
  this.need('entries.view');const account=words(r.account,'Account',20).toUpperCase(),party=words(r.party,'Customer or supplier',20).toUpperCase(),number=words(r.number,'Number',40).toUpperCase(),sites=this.scope(r),family=this.family(account),only=`(? = '' OR account IN (${marks(family)})) AND (? = '' OR customer = ?) AND (? = '' OR number = ?) AND site IN (${marks(sites)})`,same=[account,...family,party,party,number,number,...sites],[where,values]=this.range(r,only,same);
  const {code,turn}=this.ledger(r.ledger),add=(rows:Json[])=>rows.reduce((sum,row)=>sum+turn(saved(row.debit),row.date,row.number)-turn(saved(row.credit),row.date,row.number),ZERO),from=dateOf(r.from,'Start date');
  const listed=this.rows(`SELECT id,number,line,date,account,customer AS party,debit,credit,currency,description,source,site,(SELECT kind FROM documents WHERE documents.number = entries.source) AS kind ${where} ORDER BY id DESC LIMIT ?`,...values,LISTED),matches=this.matches();
  return {ledger:code,total:this.row(`SELECT count(*) AS n ${where}`,...values)!.n,opening:text(from?add(this.rows(`SELECT number,date,debit,credit FROM entries WHERE ${only} AND date < ?`,...same,from)):ZERO),closing:text(add(this.rows(`SELECT number,date,debit,credit FROM entries WHERE ${only} AND date <= ?`,...same,values.at(-1)))),
   entries:listed.map(({id,...row})=>({...row,match:'',matched:'',...matches.get(Number(id)),ledgerDebit:text(turn(saved(row.debit),row.date,row.number)),ledgerCredit:text(turn(saved(row.credit),row.date,row.number))}))};
 }
 /** The balance of every account, or of every customer and supplier. */
 private balances(r:Json):Json{
  this.need('entries.view');const people=r.by==='party',from=dateOf(r.from,'Start date'),to=dateOf(r.to,'End date')||'9999-12-31',found=new Map<string,Json>(),sites=this.scope(r),mains=this.mains();
  for(const row of this.rows(`SELECT date,account,customer AS party,debit,credit FROM entries WHERE date <= ? AND site IN (${marks(sites)}) ORDER BY account,customer`,to,...sites)){
   if(people&&!row.party)continue;const main=people?'':mains.get(row.account);
   for(const account of main?[row.account,main]:[row.account]){
   const key=people?`${row.party}\n${account}`:account,line=found.get(key)||{account,...(main&&account!==main?{under:main}:{}),party:people?row.party:'',opening:text(ZERO),debit:text(ZERO),credit:text(ZERO),closing:text(ZERO)};found.set(key,line);
   const amount=saved(row.debit)-saved(row.credit);add(line,'closing',amount);if(row.date<from)add(line,'opening',amount);else{add(line,'debit',saved(row.debit));add(line,'credit',saved(row.credit))}
   }
  }
  return {balances:(people?[...found.values()]:[...found.values()].sort((a,b)=>a.account<b.account?-1:1)).map(line=>{const named=people?this.record('customers',line.party)||this.record('suppliers',line.party):this.record('accounts',line.account);return {...line,name:named?.name||'',...(people?{}:{type:named?this.typedAccount(named).type:''})}})};
 }

 /** What a new document can be made from, with no more than the person needs to make it. */
 /** The group of a product, such as Grocery, which its category belongs to. */
 private groupOf(product:string):string{return this.record('categories',this.record('products',product)?.category||'')?.group||''}
 private choices(kind:string,r:Json):Json{
  const {key,side:name,role}=this.kind(kind),side=sides[name];if(!this.can(`${key}.create`)&&!this.can(`${key}.modify`))this.need(`${key}.create`);
  const brief=(d:Json,more:Json):Json=>{const {number,party,partyName,date,site}=this.named(d);return {number,party,partyName,date,site,...more}},products=this.all('products').filter(p=>p.active),mine=this.mine(),held:Record<string,Json>={};
  for(const row of this.big('SELECT product,site,sum(quantity) AS n FROM stock GROUP BY product,site'))if(mine.includes(row.site))(held[row.product]??={})[row.site]=text(row.n);
  const item=(p:Json,...more:string[]):Json=>Object.fromEntries(['code','name','unit','boxUnit','boxSize',...more].map(name=>[name,p[name]]));
  const open=(d:Json,done:string)=>d.lines.map((line:Json,at:number)=>({line:at+1,product:line.product,description:line.description,unit:line.unit,left:text(saved(line.quantity)-saved(line[done])),...(kind==='receipt'||kind==='transfer'?{expiry:this.record('products',line.product)!.expiry}:{})})).filter((line:Json)=>saved(line.left)>ZERO);
  if(role==='till')return {places:mine.map(site=>({site,open:this.tillOf(site)?.number||'',opening:this.tillLast(site)?.counted||''})),banks:this.banking()};
  const tills=()=>this.tills();
  if(role==='spend')return {tills:tills(),banks:this.banking(),accounts:this.all('accounts').filter(row=>row.active).map(row=>this.typedAccount(row)).filter(row=>row.type==='Expense'||this.banks(OPENED[0]).some(one=>one.code===row.code)).map(({code,name,type})=>({code,name,type})),currencies:this.all('currencies').filter(c=>c.active).map(c=>({code:c.code,rates:c.rates}))};
  if(role==='stock')return {products:products.filter(p=>p.stock).map(p=>({...item(p,'expiry'),held:held[p.code]||{}})),...(kind==='transfer'?{sites:this.all('sites').filter(site=>site.active).map(({code,name})=>({code,name})),from:this.every('porder').filter(d=>d.from&&mine.includes(d.from)&&!d.closed).map(d=>brief(d,{lines:open(d,'delivered'),site:d.from,to:d.site,partyName:this.record('sites',d.site)?.name||d.site})).filter(d=>d.lines.length)}:{})};
  if(role==='count')return {products:products.filter(p=>p.stock).map(p=>item(p)),categories:this.all('categories').map(({code,name,group})=>({code,name,group})),brands:this.all('brands').map(({code,name})=>({code,name}))};
  if(kind==='request')return {products:products.map(p=>item(p))};
  if(role==='first'||role==='order'){
   const now=today(),taxes=this.all('rules').filter(rule=>rule.active).map(rule=>({rule:rule.rule,level:rule.level,tax:rule.tax,rate:this.record('taxes',rule.tax)!.rates.filter((line:Json)=>line.from<=now).at(-1)?.rate||text(ZERO)}));
   return {parties:this.all(side.parties).filter(p=>p.active).map(p=>({code:p.code,name:p.name,taxRule:p.taxRule,terms:p.terms??'',blocked:p.credit==='Blocked',...(kind==='order'?{onCredit:saved(p.limit||'0')>ZERO}:{})})),terms:this.all('terms').filter(t=>t.active).map(({code,name})=>({code,name})),prices:side.party==='Customer'?this.all('prices').filter(one=>one.active):[],products:products.map(p=>({...item(p,'taxLevel','stock'),price:p[side.price],boxPrice:side.price==='price'?p.boxPrice:'',held:held[p.code]||{},...(kind==='porder'?{group:this.groupOf(p.code)}:{})})),taxes,
    currencies:this.all('currencies').filter(c=>c.active).map(c=>({code:c.code,rates:c.rates})),
    from:role==='order'?this.near(side.first,r).filter(d=>!d.order&&!d.closed).map(d=>brief(d,{lines:d.lines,...(d.total?{total:d.total,currency:d.currency,rate:d.rate}:{})})):[]};
  }
  let from:Json[]=[];
  if(role==='pay')from=this.near(side.order,r).filter(d=>kind!=='payment'||this.seen(d)&&!waits(d)).filter(d=>this.balance(d)>ZERO||this.balance(d)<ZERO&&(kind!=='payment'||this.can('credits.create'))).map(d=>{const balance=this.balance(d);return brief(d,{total:d.total,refund:balance<ZERO,left:text(balance<ZERO?-balance:balance),currency:d.currency})});if(role==='pay')return {from,tills:tills(),banks:this.banking()};
  if(role==='bill')from=[...this.near(side.move,r).filter(d=>d.validated&&!d.bill&&!this.unprinted(d)).map(d=>brief(d,{role:'move',order:d.order,currency:this.load(d.order,side.order).currency,...sums(this.billed(d,this.load(d.order,side.order)))})).filter(d=>saved(d.total)>ZERO),...this.near(side.order,r).filter(d=>d.category===DIRECT&&!d.bill).map(d=>brief(d,{role:'order',order:d.number,currency:d.currency,net:d.net,tax:d.tax,total:d.total}))];
  if(role==='credit')from=[...this.near(side.back,r).filter(d=>!d.deducted&&!d.credit).map(d=>brief(d,{role:'back',lines:[]})),...this.near(side.bill,r).map(d=>brief(d,{role:'bill',lines:open(d,'credited')})).filter(d=>d.lines.length)];
  if(role==='move')from=this.near(side.order,r).filter(d=>d.category===NORMAL&&!d.closed&&(kind!=='delivery'||this.released(d))).map(d=>brief(d,{lines:open(d,'delivered')})).filter(d=>d.lines.length);
  if(role==='back')from=this.near(side.move,r).filter(d=>d.validated).map(d=>brief(d,{order:d.order,invoiced:!!d.bill,lines:open(d,'returned')})).filter(d=>d.lines.length);
  return {from};
 }
}
/** What a payment or expense does to the money of the company, in its own currency: above 0 it comes in. */
/** An order or invoice whose discount waits for approval. */
export const waits=(d:Json):boolean=>d.askedDiscount?.state==='Waiting';
/** The numbers of the ten a main account starts: 1001 to 1009 for 1000. Null when it does not end in a number. */
const tenOf=(main:string):string[]|null=>{const parts=/^(.*?)([0-9]+)$/.exec(main);if(!parts)return null;const at=Number(parts[2].slice(-1)),start=main.slice(0,-1);return Array.from({length:9-at},(_,n)=>start+String(at+n+1))};
export const flowOf=(d:Json)=>own(saved(d.amount),d.rate)*BigInt((d.kind==='payment')===!d.refund?1:-1);
/** 1234.5000 as 1,234.50 */
const figure=(value:string,least=2)=>{const [whole,part]=value.split('.'),cut=part.replace(/0+$/,'').padEnd(least,'0');return whole.replace(/\B(?=(\d{3})+$)/g,',')+(cut?'.'+cut:'')};
/** Deliveries are validated and invoices posted as they are made, unless the company does it by hand. */
const AT_ONCE='At once',BY_HAND='By hand',CASH_SALE='Cashier',CREDIT_SALE='Branch customer receipt';
/** The orders a cashier sees, in the words of the database. One from before there were two types follows its customer. */
export const AT_TILL=`coalesce(json_extract(payload,'$.channel'),(SELECT CASE WHEN coalesce(json_extract(customers.payload,'$.limit'),'0.0000') = '0.0000' THEN '${CASH_SALE}' ELSE '${CREDIT_SALE}' END FROM customers WHERE code = documents.customer)) = '${CASH_SALE}'`;
const TRACED:Record<string,string>={party:'BP',date:'Date',reference:'Reference',valid:'Validity date',channel:'Order type',category:'Category',terms:'Payment term',currency:'Currency',net:'Amount - tax',tax:'Tax',total:'Amount + tax'},TRACED_LINE:Record<string,string>={product:'product',pack:'unit',quantity:'quantity',grossPrice:'gross price',discount:'discount %',sample:'sample'};
const NORMAL='Normal',DIRECT='Direct invoicing',BRANCH='Head office';
const add=(record:Json,key:string,amount:bigint)=>{record[key]=text(saved(record[key])+amount)};
/** A line for this quantity. Its tax is worked out and rounded on the line, which is this app's own choice. */
const priced=({delivered:_,...line}:Json,quantity:bigint):Json=>{const amount=divide(saved(line.netPrice)*quantity,UNIT);return {...line,quantity:text(quantity),amount:text(amount),taxAmount:text(divide(amount*saved(line.rate),HUNDRED))}};
const sums=(lines:Json[])=>{const sum=(key:string)=>lines.reduce((all,line)=>all+saved(line[key]),ZERO),net=sum('amount'),tax=sum('taxAmount');return {net:text(net),tax:text(tax),total:text(net+tax)}};
const worth=(line:Json,quantity:bigint)=>saved(sums([priced(line,quantity)]).total);
/** A quantity of boxes or units, in the units the stock is kept in. */
const pieces=(line:{size:number;unit:string},quantity:bigint,at:string)=>{const size=BigInt(line.size);if(line.size>1&&quantity*size%UNIT)no(`${at}: ${text(quantity)} ${line.unit} is not a whole number of units`);return quantity*size};
/** An amount in the company's currency, at the rate its document keeps. */
export const own=(amount:bigint,rate:string)=>divide(amount*saved(rate),UNIT);
export const person=(row:Json):User=>({id:row.id,username:row.username,name:row.name,role:row.role,permissions:JSON.parse(row.permissions).filter((one:string)=>allowed(row.role,one)),sites:JSON.parse(row.sites),active:!!row.active});
/** A date written as 2026-01-31. */
export function dateOf(value:unknown,name:string,required=false):string{
 const clean=words(value,name,10,required);if(clean&&!(/^\d{4}-\d{2}-\d{2}$/.test(clean)&&clean>='1900'&&!Number.isNaN(Date.parse(clean))&&new Date(clean+'T00:00:00Z').toISOString().startsWith(clean)))no(`${name} is not a date`);return clean;
}
/** The date of a document: today unless another is typed, and never later. */
const day=(value:unknown)=>{const found=dateOf(value,'Date')||today();if(found>today())no('The date cannot be later than today');return found};
export const today=()=>new Date().toLocaleDateString('sv-SE');
const iso=(date:Date)=>date.toISOString().slice(0,10),lastDay=(year:number,month:number)=>new Date(Date.UTC(year,month+1,0)).getUTCDate();
/** When an invoice is due: first the end of its month if asked for, then the months, then the days. A month without that day gives its last day. */
function dueOf(value:string,term:Json|null):string{
 if(!term)return value;const [year,month,typed]=value.split('-').map(Number),from=term.end?lastDay(year,month-1):typed,at=year*12+month-1+term.months,to=Math.floor(at/12);
 return iso(new Date(Date.UTC(to,at%12,Math.min(from,lastDay(to,at%12))+term.days)));
}
