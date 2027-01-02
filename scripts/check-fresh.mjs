// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Starting fresh, the links that sign one person in, and who may talk to the app, in both versions.
import assert from 'node:assert/strict';
import {scryptSync} from 'node:crypto';
import {existsSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {request} from 'node:http';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';

process.env.TOTE_VPN_TEST='198.18.0.0/16'; // A range the shipped list does not hold, so the checks are the same whatever the list says today
const access=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8'));let checks=0;
const PAST=['documents','movements','stock','costs','sales','entries','events','counters','counting','periods','mails','notices','outbox'],KEPT=['company','users','visits','sites','products','customers','suppliers','categories','accounts','currencies','prices'];
async function flow(app,keys){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(now|made|expires|used|time)":[1-9]\d*/g,'"$1":1').replace(/"token":"[0-9a-f]{64}"/,'"token":"x"').replace(/"(last|first|seconds|started|hits|id|signs)":\d+/g,'"$1":1').replace(/"copy":"[^"]*"/,'"copy":"x"'))]);return body};
 const db=(work,write)=>{const open=new DatabaseSync(app.path,{readOnly:!write});try{return work(open)}finally{open.close()}},counts=(names,path=app.path)=>{const open=new DatabaseSync(path,{readOnly:true});try{return Object.fromEntries(names.map(name=>[name,open.prepare(`SELECT COUNT(*) AS n FROM ${name}${name==='notices'?' WHERE user > 0':''}`).get().n]))}finally{open.close()}};
 const made=async()=>go(app,'setup',{company:company({...accounts,name:'Fresh & Co'}),administrator:{name:'Test Admin',username:'admin',password:keys.admin},categories:[{code:'FOOD',name:'Food',group:'Grocery'}]});await made();
 for(const [name,role] of [['cashier','Cashier'],['sales','Sales'],['gone','Sales']])await go(app,'users.save',{user:{username:name,name:'Test '+name,role,permissions:access.roles[role],sites:['T1'],active:name!=='gone',password:keys.other}});
 const people=Object.fromEntries((await go(app,'users.list')).users.map(user=>[user.username,user]));
 await go(app,'customers.save',{record:{code:'C1',name:'Shop',active:true,limit:'900000000'},isNew:true});await go(app,'products.save',{record:{code:'P1',name:'Rice',category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true},isNew:true});await go(app,'currencies.save',{record:{code:'EUR',name:'Euro',active:true,rates:[{from:'2020-01-01',rate:'2'}]},isNew:true});
 const sell=async()=>{await go(app,'create',{kind:'stockin',description:'Start',lines:[{product:'P1',quantity:'9'}]});const order=(await go(app,'create',{kind:'order',party:'C1',category:'Normal',lines:[{product:'P1',quantity:'2',grossPrice:'100'}]})).document,moved=(await go(app,'create',{kind:'delivery',order:order.number,lines:[{line:1,quantity:'2'}]})).document;await go(app,'validate',{number:moved.number});const bill=(await go(app,'create',{kind:'invoice',move:moved.number})).document;await go(app,'post',{kind:'invoice',number:bill.number});return order.number};
 const first=await sell();

 // Links: who may make them, what they open, and when they end
 const nobody=app.other(),cashier=app.other(),byPassword=app.other();await go(byPassword,'signin',{username:'cashier',password:keys.other});
 for(const [action,rest] of [['links.list',{}],['links.make',{user:people.cashier.id,days:'3'}],['links.stop',{user:people.cashier.id}],['clear',{what:'documents',name:'Fresh & Co',password:keys.other}]]){await go(byPassword,action,rest,403);await go(nobody,action,rest,401)}
 await go(app,'links.make',{user:people.admin.id,days:'3'},400);await go(app,'links.make',{user:people.gone.id,days:'3'},400);await go(app,'links.make',{user:999,days:'3'},404);for(const days of ['0','31','x',''])await go(app,'links.make',{user:people.cashier.id,days},400);
 const one=await go(app,'links.make',{user:people.cashier.id,days:'3'}),now=Date.now()/1000;assert.ok(Math.abs(one.expires-now-3*86400)<5,'Three days from now');assert.ok(!db(open=>JSON.stringify(open.prepare('SELECT * FROM links').all())).includes(one.token),'Only a digest is kept');
 assert.ok(!JSON.stringify(await go(app,'links.list')).includes(one.token));for(const link of ['','x','0'.repeat(64),null,one.token.toUpperCase()])await go(nobody,'signin.link',{link},401);
 const inside=await go(cashier,'signin.link',{link:one.token});assert.equal(inside.user.username,'cashier');assert.equal((await go(cashier,'boot')).state,'ready');await go(cashier,'users.list',{},403);assert.ok((await go(app,'links.list')).links[0].used>0);
 assert.equal(db(open=>open.prepare('SELECT COUNT(*) AS n FROM sessions WHERE expires = ?').get(one.expires).n),1,'The session ends with the link');
 const phone=app.other();await go(phone,'signin.link',{link:one.token});const two=await go(app,'links.make',{user:people.cashier.id,days:'1'});await go(nobody,'signin.link',{link:one.token},401);for(const who of [cashier,phone])assert.equal((await go(who,'boot')).state,'signin','A new link ends the old one');assert.equal((await go(byPassword,'boot')).state,'ready','Who came with a password stays');
 await go(cashier,'signin.link',{link:two.token});await go(app,'links.stop',{user:people.cashier.id});assert.equal((await go(cashier,'boot')).state,'signin');await go(cashier,'signin.link',{link:two.token},401);assert.equal((await go(app,'links.list')).links.length,0);
 const sales=app.other(),three=await go(app,'links.make',{user:people.sales.id,days:'3'});await go(sales,'signin.link',{link:three.token});db(open=>{open.exec('UPDATE links SET expires = 1000; UPDATE sessions SET expires = 1000 WHERE user = '+people.sales.id)},true);assert.equal((await go(sales,'boot')).state,'signin','It ends by itself');await go(sales,'signin.link',{link:three.token},401);
 for(const change of [{active:false},{password:keys.admin},{role:'Administrator',permissions:[]}]){await go(app,'users.save',{user:{...people.sales,active:true}});const link=await go(app,'links.make',{user:people.sales.id,days:'3'});await go(sales,'signin.link',{link:link.token});await go(app,'users.save',{user:{...people.sales,...change}});assert.equal((await go(sales,'boot')).state,'signin',JSON.stringify(change));await go(sales,'signin.link',{link:link.token},401)}

 // Who may talk to the app: this computer, and the one address it is shared at
 const ask=(host,origin,path='/api')=>new Promise((done,fail)=>{const sent=request({host:'127.0.0.1',port:app.port,path,method:path==='/'?'GET':'POST',headers:{Host:host,'User-Agent':'Mozilla/5.0 Safari',...(origin?{Origin:origin}:{}),'Content-Type':'application/json',Cookie:app.cookie}},answer=>{answer.resume();answer.on('end',()=>done(answer))});sent.on('error',fail);sent.end(path==='/'?undefined:'{"action":"boot"}')}),place=join(dirname(app.path),'address.txt'),site='tote-check.example.com';
 rmSync(place,{force:true});assert.equal((await ask(site,`https://${site}`)).statusCode,403);writeFileSync(place,`https://${site}`);assert.equal((await go(app,'links.list')).address,`https://${site}`);
 assert.equal((await ask(site,`https://${site}`)).statusCode,200);for(const [host,origin] of [[site,`http://${site}`],[site,'https://evil.example.com'],['evil.example.com','https://evil.example.com'],['evil.example.com',`https://${site}`],[`127.0.0.1:${app.port}`,`https://${site}`],[site,'']])assert.equal((await ask(host,origin)).statusCode,403,`${host} ${origin}`);
 writeFileSync(place,'http://not-safe.example.com');assert.equal((await ask('not-safe.example.com','http://not-safe.example.com')).statusCode,403);rmSync(place);assert.equal((await ask(site,`https://${site}`)).statusCode,403,'Closed again at once');
 const page=await ask(`127.0.0.1:${app.port}`,'','/');for(const [name,wanted] of [['x-robots-tag',/noindex/],['content-security-policy',/frame-ancestors 'none'/],['x-frame-options',/DENY/],['cross-origin-resource-policy',/same-origin/],['permissions-policy',/camera=\(\)/]])assert.match(page.headers[name]||'',wanted,name);checks+=16;

 // The user log: who, from where, how long, what, and signs of copying
 for(const action of ['log.list','signs.list','signs.seen']){await go(byPassword,action,{},403);await go(nobody,action,{},401)}
 const seen=async(rest={})=>(await app.send('log.list',rest)).body,far=async(path,agent,ip='203.0.113.7',origin='')=>{writeFileSync(place,`https://${site}`);try{return await new Promise((done,fail)=>{const sent=request({host:'127.0.0.1',port:app.port,path,method:path==='/api'?'POST':'GET',headers:{Host:site,'User-Agent':agent,'CF-Connecting-IP':ip,'Content-Type':'application/json',...(origin?{Origin:origin}:{})}},answer=>{answer.resume();answer.on('end',()=>done(answer.statusCode))});sent.on('error',fail);sent.end(path==='/api'?JSON.stringify({action:'signin',username:'cashier',password:keys.other}):undefined)})}finally{rmSync(place)}};
 const phoneAgent='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/605.1';
 assert.equal(await far('/',phoneAgent),200);for(const agent of ['Wget/1.21','HTTrack 3.0','python-requests/2.32',''])assert.equal(await far('/',agent),403,agent);assert.equal(await far('/','WhatsApp/2.23'),200,'A link sent in a chat is no copying');assert.equal(await far('/.git/config',phoneAgent),403);assert.equal(await far('/lib/store.ts',phoneAgent),403);assert.equal(await far('/api',phoneAgent),403);assert.equal(await far('/api',phoneAgent,'198.51.100.9',`https://${site}`),200);
 await go(byPassword,'log.note',{what:'screen',detail:'ORDERS'});await go(byPassword,'log.note',{what:'screen',detail:'ORDERS'});await go(byPassword,'log.note',{what:'source'});await go(byPassword,'log.note',{what:'nonsense',detail:'x'});for(let i=0;i<10;i++)await go(byPassword,'log.note',{what:'download',detail:'List '+i});
 await go(app.other(),'signin',{username:'cashier',password:'wrong'},401);await go(app.other(),'signin',{username:'a-typed-password',password:'wrong'},401);
 let log=await seen();const did=(name,what)=>log.acts.filter(row=>row.username===name&&row.did===what);
 assert.ok(log.visits.some(row=>row.username==='cashier'&&row.ip==='198.51.100.9'&&row.agent===phoneAgent),'The address and the device');assert.equal(did('cashier','Opened').length,1,'A screen opened twice in a minute counts once');assert.ok(did('admin','Created').some(row=>row.detail===first&&row.thing==='order'));assert.ok(did('admin','Made a link').some(row=>row.detail==='cashier'));assert.ok(did('cashier','Signed in with a link').length&&did('cashier','Was refused').length&&did('cashier','Sign-in refused').length);
 assert.ok(!JSON.stringify(log).includes('a-typed-password'));assert.ok(!JSON.stringify(log).includes(keys.other)&&!JSON.stringify(log).includes(two.token));
 for(const what of ['Read by a copying tool','Looked for the source of the app','Opened under an unknown address','Called from another site',"Read without the app's pages",'Asked for the source of the page','Downloads many lists'])assert.ok(log.signs.some(row=>row.what===what),what);assert.equal(log.signs.find(row=>row.what==='Read by a copying tool').count,4);assert.ok((await app.send('signs.list')).body.unread>=7);
 assert.deepEqual((await seen({from:'2020-01-01',to:'2020-01-02'})).visits,[]);assert.ok((await seen({user:'cashier'})).acts.every(row=>row.username==='cashier'));
 // Time: a gap of a minute counts, a long one does not, and neither does an idle page
 const time=()=>db(open=>open.prepare("SELECT seconds FROM visits WHERE username = 'admin' AND ip = '127.0.0.1' ORDER BY id DESC LIMIT 1").get().seconds),back=many=>db(open=>open.prepare("UPDATE visits SET last = last - ? WHERE username = 'admin'").run(many),true);
 let was=time();back(60);await go(app,'alerts');assert.ok(Math.abs(time()-was-60)<=2);was=time();back(600);await go(app,'alerts');assert.ok(time()-was<=2);back(60);await go(app,'alerts',{idle:true});assert.ok(time()-was<=2);
 db(open=>open.exec("UPDATE signs SET last = last - 5, first = first - 5"),true);await go(app,'signs.seen');assert.equal((await go(app,'signs.list')).unread,0);checks+=30;
 // Signs of copying are for the owner, the login the company was created with. Another administrator sees the log without them
 {
  const partner=app.other(),{user:{id}}=await go(app,'users.save',{user:{username:'partner',name:'Partner',role:'Administrator',permissions:[],sites:[],active:true,password:keys.other}}),{owner,user}=await go(partner,'signin',{username:'partner',password:keys.other});
  assert.equal(user.role,'Administrator');assert.equal(owner,undefined);assert.equal((await go(app,'boot')).owner,true);for(const action of ['signs.list','signs.seen'])await go(partner,action,{},403);
  const theirs=(await partner.send('log.list')).body,ours=await seen();assert.ok(ours.signs.length>=7&&theirs.visits.length>0);for(const rest of [{},{mine:true},{visit:1}]){const {signs,devices}=(await partner.send('log.list',rest)).body;assert.deepEqual([signs,devices],[[],[]])}
  // Nor what the owner did, and nothing of the owner's login can be changed; the rest of an administrator's work is as before
  const his=ours.visits.find(row=>row.username==='admin'&&row.steps>0);assert.ok(his.steps>0&&(await seen({visit:his.id})).acts.length>0);
  for(const rest of [{},{mine:true},{user:'admin'},{visit:his.id},{visit:his.id,mine:true}]){const got=(await partner.send('log.list',rest)).body;for(const part of ['visits','acts','people'])assert.ok(!got[part].some(row=>row.username==='admin'),part+JSON.stringify(rest))}
  assert.deepEqual(theirs.visits.filter(row=>row.username!=='partner').map(row=>row.id),ours.visits.filter(row=>!['admin','partner'].includes(row.username)).map(row=>row.id),'Everyone else, as the owner sees them');
  for(const [action,rest] of [['log.mine',{}],['log.mine',{stop:1}],['log.visit',{visit:his.id,own:false}],['log.visit',{visit:1,own:true}]])await go(partner,action,rest,403);
  const all=(await go(partner,'users.list')).users,boss=all.find(one=>one.username==='admin');assert.deepEqual(all.filter(one=>one.owner).map(one=>one.username),['admin']);
  for(const change of [{password:keys.other},{name:'Someone else'},{username:'mine'},{role:'Sales',permissions:[]},{active:false}])await go(partner,'users.save',{user:{...boss,...change}},403);
  await go(partner,'users.save',{user:{...boss,id:String(boss.id),password:keys.other}},404);await go(app.other(),'signin',{username:'admin',password:keys.other},401);await go(app.other(),'signin',{username:'admin',password:keys.admin});
  await go(partner,'users.save',{user:{...all.find(one=>one.username==='cashier'),name:'Cashier'}});
  // Also after the owner takes another login: what was done under the old one goes along
  await go(app,'users.save',{user:{...boss,username:'the-owner'}});for(const rest of [{},{user:'admin'},{user:'the-owner'}]){const got=(await partner.send('log.list',rest)).body;for(const part of ['visits','acts','people'])assert.ok(!got[part].some(row=>['admin','the-owner'].includes(row.username)),part)}
  assert.ok((await seen({user:'the-owner'})).visits.length>0);await go(app,'users.save',{user:boss});
  assert.ok((await app.send('notices.get')).body.kinds.includes('signs')&&!(await partner.send('notices.get')).body.kinds.includes('signs'));await go(partner,'signout');
  await go(app,'users.save',{user:{id,username:'partner',name:'Partner',role:'Sales',permissions:[],sites:['T1'],active:false}});checks+=8;
 }
 // An administrator looks at someone's account: what they see, no more and no less, and nothing of it is kept anywhere
 {
  const whole=()=>db(open=>JSON.stringify(open.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(({name})=>[name,open.prepare(`SELECT * FROM ${name}`).all()]))),watch=JSON.parse(readFileSync(new URL('../lib/watch.json',import.meta.url),'utf8')),as='cashier',own=await go(byPassword,'boot'),lists={};
  for(const action of ['customers.list','products.list','documents.list','users.list','company.get','home','alerts','figures','stock.list','dashboard','notices.get','cashiers','bank.list','terms.list']){const got=await byPassword.send(action,{kind:'invoice'});lists[action]=[got.status,got.body]}
  await go(app,'boot');const before=whole(),seen=await go(app,'boot',{as});assert.equal(seen.looking,true);assert.deepEqual({...seen,looking:undefined},{...own,looking:undefined},'The same as they see themselves');
  for(const [action,[status,body]] of Object.entries(lists)){const got=await app.send(action,{kind:'invoice',as});assert.equal(got.status,status,action);if(status===200&&!['alerts','notices.get'].includes(action))assert.deepEqual(got.body,body,action);checks++}
  for(const action of watch.looks){const {status}=await app.send(action,{as,kind:'invoice'});assert.ok(status<500,action)}
  for(const action of watch.still)assert.deepEqual(await go(app,action,{as,what:'screen',detail:'LOOKED',key:'home',value:{}}),{});
  for(const [action,rest] of [['create',{kind:'payment',party:'C1',amount:'1'}],['post',{kind:'payment',number:'X'}],['delete',{kind:'payment',number:'X'}],['customers.save',{record:{code:'C9',name:'X',active:true},isNew:true}],['password.change',{current:keys.other,password:keys.admin}],['alerts.do',{}],['notices.save',{}],['device.add',{}],['device.remove',{}],['users.save',{user:{}}],['log.list',{}],['log.mine',{}],['clear',{what:'documents',name:'Fresh & Co',password:keys.admin}],['signout',{}],['signin',{username:'cashier',password:'wrong'}],['setup',{}],['rates.look',{}],['nonsense',{}]])await go(app,action,{...rest,as},403);
  assert.equal(whole(),before,'Nothing changed, and nothing is in the log');assert.equal((await go(app,'boot')).user.username,'admin');
  await go(app,'boot',{as:'nobody.here'},404);await go(app,'boot',{as:null},404);await go(app,'boot',{as:'admin'},400);assert.equal((await go(nobody,'boot',{as})).state,'signin');await go(nobody,'home',{as},401);for(const action of ['boot','home','users.list'])await go(byPassword,action,{as:'sales'},403);
 }
 // Guessing passwords, flooding, and what only the computer Tote runs on may do. Each place is an address of its own
 {
  const from=(ip,action,rest={},cookie='')=>new Promise((done,fail)=>{writeFileSync(place,`https://${site}`);const sent=request({host:'127.0.0.1',port:app.port,path:'/api',method:'POST',headers:{Host:site,Origin:`https://${site}`,'User-Agent':phoneAgent,'CF-Connecting-IP':ip,'Content-Type':'application/json',Cookie:cookie}},answer=>{let text='';answer.on('data',part=>{text+=part});answer.on('end',()=>done({status:answer.statusCode,body:JSON.parse(text),cookie:(answer.headers['set-cookie']||[]).map(one=>one.split(';')[0]).join('; '),set:String(answer.headers['set-cookie'])}))});sent.on('error',fail);sent.end(JSON.stringify({...rest,action}))}),kept=key=>db(open=>open.prepare('SELECT count FROM failures WHERE username = ?').get(key)?.count||0),put=(key,count)=>db(open=>open.prepare('INSERT OR REPLACE INTO failures VALUES (?, ?, ?)').run(key,count,Math.floor(Date.now()/1000)+500),true),acts=()=>db(open=>open.prepare('SELECT COUNT(*) AS n FROM acts').get().n);
  const guess=(ip,username='cashier',password='wrong')=>from(ip,'signin',{username,password}),mine='198.51.100.9',right=(ip,username='cashier')=>guess(ip,username,username==='admin'?keys.admin:keys.other);
  db(open=>open.exec('DELETE FROM failures'),true);const first=await right(mine);assert.equal(first.status,200);assert.match(first.set,/HttpOnly; SameSite=Strict; Secure/);
  for(let i=0;i<5;i++)assert.equal((await guess('192.0.2.1')).status,401);const were=acts();for(let i=0;i<3;i++)assert.equal((await right('192.0.2.1')).status,429,'Stopped, even with the right one');assert.equal(acts(),were,'Being stopped writes no more lines');
  assert.equal((await right('192.0.2.2')).status,200,'Nobody can lock someone else out');assert.equal((await right(mine)).status,200);
  db(open=>open.exec('DELETE FROM failures'),true);for(let i=0;i<30;i++)assert.equal((await guess('192.0.2.3','name'+i)).status,401);assert.equal((await guess('192.0.2.3','name31')).status,429,'One place, many logins');assert.equal((await right('192.0.2.3','admin')).status,429);assert.equal(kept('AT 192.0.2.3'),30);assert.ok(db(open=>open.prepare("SELECT COUNT(*) AS n FROM acts WHERE ip = '192.0.2.3'").get().n)<=2,'One line an hour');
  db(open=>open.exec('DELETE FROM failures'),true);for(const end of ['1','2:3','ffff:1:2:3'])assert.equal((await guess(`2001:db8:0:7::${end}`,'cashier')).status,401);assert.equal(kept('AT 2001:db8:0:7'),3,'One line has many of the longer addresses');
  put('TO cashier',50);assert.equal((await right('192.0.2.9')).status,429,'Guessed from many places');assert.equal((await right(mine)).status,200,'but not where this login was used before');db(open=>open.exec('DELETE FROM failures'),true);put('ALL',200);assert.equal((await right('192.0.2.9')).status,429);assert.equal((await right(mine)).status,200);db(open=>open.exec('DELETE FROM failures'),true);
  // Inside, too: the password asked for again is not for guessing, and a changed one ends the link
  const {id}=people.cashier,link=await go(app,'links.make',{user:id,days:'3'}),inside=(await from(mine,'signin.link',{link:link.token})).cookie;for(let i=0;i<5;i++)assert.equal((await from(mine,'password.change',{current:'wrong',password:keys.other},inside)).status,400);assert.equal((await from(mine,'password.change',{current:keys.other,password:keys.other},inside)).status,429);db(open=>open.exec('DELETE FROM failures'),true);
  assert.equal((await from(mine,'password.change',{current:keys.other,password:keys.other},inside)).status,200);assert.equal((await from(mine,'boot',{},inside)).body.state,'ready');assert.equal((await from(mine,'signin.link',{link:link.token})).status,401,'The link ended with the old password');await go(byPassword,'signin',{username:'cashier',password:keys.other});
  // From outside nobody creates a company, or leaves Tote without one
  const boss=(await right(mine,'admin')).cookie;assert.equal((await from(mine,'setup',{})).status,403);assert.equal((await from(mine,'clear',{what:'all',name:'Fresh & Co',password:keys.admin},boss)).status,400);assert.equal((await from(mine,'boot',{},boss)).body.user.username,'admin');
  // A flood of strange requests is counted for a while, and then costs nothing more
  for(let i=0;i<70;i++)assert.equal(await far('/.env',phoneAgent,'203.0.113.200'),403);const many=db(open=>open.prepare("SELECT SUM(count) AS n FROM signs WHERE ip = '203.0.113.200'").get().n);assert.ok(many>=59&&many<=65,String(many));
  // The browser runs Tote's own scripts and nothing else
  const policy=(await ask(`127.0.0.1:${app.port}`,'','/')).headers['content-security-policy'],own=/script-src ([^;]*)/.exec(policy)[1];assert.match(policy,/default-src 'none'/);assert.ok(!own.includes('unsafe')&&own.includes('sha256-'),own);
  rmSync(place,{force:true});checks+=130;
 }
 // A sign-in over a VPN or datacenter is turned away; this computer and the owner's own marked devices are not. The block leaves no trace, so the later checks see the log exactly as before
 {
  const was=db(open=>Object.fromEntries(['visits','acts','signs','mine'].map(table=>[table,open.prepare(`SELECT MAX(id) AS n FROM ${table}`).get().n||0])));
  const from=(ip,action,rest={},cookie='')=>new Promise((done,fail)=>{writeFileSync(place,`https://${site}`);const sent=request({host:'127.0.0.1',port:app.port,path:'/api',method:'POST',headers:{Host:site,Origin:`https://${site}`,'User-Agent':phoneAgent,'CF-Connecting-IP':ip,'Content-Type':'application/json',Cookie:cookie}},answer=>{let text='';answer.on('data',part=>{text+=part});answer.on('end',()=>done({status:answer.statusCode,body:JSON.parse(text),set:String(answer.headers['set-cookie']||'')}))});sent.on('error',fail);sent.end(JSON.stringify({...rest,action}))});
  for(const ip of ['198.18.5.5','3.5.140.1'])assert.equal((await from(ip,'signin',{username:'cashier',password:keys.other})).status,403,ip); // a made-up test range and a real datacenter address from the shipped list
  const blocked=await from('198.18.5.5','signin',{username:'cashier',password:keys.other});assert.match(blocked.body.error,/VPN/);assert.ok(!blocked.set.includes('tote_session='),'No session is given');
  assert.equal((await from('198.51.100.9','signin',{username:'cashier',password:keys.other})).status,200,'A normal address gets in');
  // A password saved by an earlier Tote still opens the door. What is kept does not say how it was made, so these numbers can never change
  const kept=db(open=>open.prepare("SELECT password FROM users WHERE username = 'cashier'").get().password),salt=Buffer.alloc(16,7),before=`scrypt$${salt.toString('hex')}$${scryptSync('saved long ago',salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex')}`,keep=value=>db(open=>open.prepare("UPDATE users SET password = ? WHERE username = 'cashier'").run(value),true);
  keep(before);const earlier=await from('198.51.100.9','signin',{username:'cashier',password:'saved long ago'});keep(kept);assert.equal(earlier.status,200,'A password saved by an earlier Tote still works');checks++;
  assert.equal((await from('198.18.5.5','signin',{username:'cashier',password:'wrong'})).status,401,'A wrong password over a VPN is just wrong, with no hint about the VPN');
  const admin=(await from('198.51.100.9','signin',{username:'admin',password:keys.admin})).set.split(',').map(one=>one.split(';')[0]).filter(Boolean).join('; ');
  const ownKey=/tote_session_own=([0-9a-f]{64})/.exec((await from('198.51.100.9','log.mine',{},admin)).set)?.[1];
  assert.ok(ownKey,'The owner marked this device');assert.equal((await from('198.18.5.5','signin',{username:'cashier',password:keys.other},'tote_session_own='+ownKey)).status,200,"The owner's own device is let in over a VPN");
  // Who is signed in and then turns a VPN on is shut out of everything until it is off, and is still signed in then
  for(const [action,rest] of [['boot',{}],['accounts.list',{}],['boot',{as:'cashier'}],['alerts',{}]]){const shut=await from('198.18.5.5',action,rest,admin);assert.deepEqual([shut.status,shut.body.vpn,Object.keys(shut.body).length],[403,true,2],action);assert.match(shut.body.error,/VPN/)}
  assert.equal((await from('198.18.5.5','device.read',{key:'x'})).status,403);assert.equal((await from('198.51.100.9','boot',{},admin)).body.state,'ready');assert.equal((await from('198.18.5.5','boot',{},admin+'; tote_session_own='+ownKey)).status,200);assert.equal((await from('198.18.5.5','boot')).body.state,'signin');checks+=9;
  assert.ok(db(open=>open.prepare("SELECT COUNT(*) AS n FROM signs WHERE what = 'Blocked Tote over a VPN'").get().n)>=1);
  const link=(await from('198.51.100.9','links.make',{user:people.cashier.id,days:'3'},admin)).body;assert.equal((await from('198.18.5.5','signin.link',{link:link.token})).status,403,'A link over a VPN is turned away too');assert.equal((await from('198.51.100.9','signin.link',{link:link.token})).status,200);
  assert.ok(db(open=>open.prepare("SELECT COUNT(*) AS n FROM signs WHERE what = 'Blocked a sign-in over a VPN'").get().n)>=2,'The block is written to the log, one row per address');
  db(open=>{for(const table of ['visits','acts','signs','mine'])open.prepare(`DELETE FROM ${table} WHERE id > ?`).run(was[table])},true); // wipe every log row this block made, so the later checks compare the two versions on the same rows
  rmSync(place,{force:true});await go(byPassword,'signin',{username:'cashier',password:keys.other});checks+=12;
 }
 // The owner's own devices stand apart, and nothing is lost. A customer at the same address stays in the list
 {
  const mac='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140.0 Safari/537.36',boss=app.other(),test=app.other(),client=app.other(),at={'User-Agent':mac},from=async(who,action,rest={},headers=at,status=200)=>{const got=await who.send(action,rest,headers);assert.equal(got.status,status,`${action}: ${JSON.stringify(got.body)}`);checks++;return got.body};
  await go(byPassword,'log.mine',{},403);await go(byPassword,'log.visit',{visit:1,own:true},403);await go(nobody,'log.mine',{},401);
  await from(client,'signin',{username:'cashier',password:keys.other},{'User-Agent':phoneAgent});await from(client,'log.note',{what:'screen',detail:'INVOICES'},{'User-Agent':phoneAgent});
  await from(boss,'signin',{username:'admin',password:keys.admin});await from(boss,'log.note',{what:'screen',detail:'STOCK'});await from(boss,'log.note',{what:'source'});
  const agents=list=>list.visits.map(row=>row.agent),every=db(open=>open.prepare('SELECT COUNT(*) AS n FROM visits').get().n),before=await from(boss,'log.list');assert.ok(agents(before).includes(mac)&&before.devices.length===0);
  assert.equal((await from(boss,'log.mine')).moved,1);assert.match(boss.cookie,/_own=[0-9a-f]{64}/);assert.equal((await from(boss,'log.mine')).moved,0,'Once is enough');assert.ok(!db(open=>JSON.stringify(open.prepare('SELECT * FROM mine').all())).includes(boss.cookie.split('_own=')[1].slice(0,64)),'Only a digest is kept');
  let list=await from(boss,'log.list');assert.ok(!agents(list).includes(mac)&&agents(list).includes(phoneAgent));assert.ok(!list.acts.some(row=>row.detail==='STOCK'||/owner's devices/.test(row.did))&&list.acts.some(row=>row.detail==='INVOICES'));assert.ok(!list.signs.some(row=>row.agent===mac));assert.deepEqual(list.devices.map(row=>[row.agent,row.this]),[[mac,1]]);
  // Under another login, after signing out, it is still the owner's device
  await from(boss,'signout');test.cookie=boss.cookie;await from(test,'signin',{username:'cashier',password:keys.other});await from(test,'log.note',{what:'screen',detail:'CASHIERS'});await from(test,'signin',{username:'admin',password:keys.admin});list=await from(test,'log.list');assert.ok(!agents(list).includes(mac)&&!list.acts.some(row=>row.detail==='CASHIERS'));
  // The same kind of browser at the same address, without the mark, is somebody else
  const like=app.other();await from(like,'signin',{username:'cashier',password:keys.other});await from(app.other(),'signin',{username:'cashier',password:'wrong'},at,401);await from(like,'log.note',{what:'screen',detail:'PRODUCTS'});list=await from(test,'log.list');const theirs=list.visits.find(row=>row.agent===mac);assert.ok(theirs&&theirs.way==='Signed in'&&theirs.steps===2,JSON.stringify([theirs,list.acts.slice(0,8)]));
  const steps=(await from(test,'log.list',{visit:theirs.id})).acts;assert.deepEqual(steps.map(row=>row.did),['Signed in','Opened'],'What one visit did, in order');
  const false_=app.other('tote_session_own='+'0'.repeat(64));await from(false_,'signin',{username:'cashier',password:keys.other});assert.equal((await from(test,'log.list')).visits.filter(row=>row.agent===mac).length,2,'A made-up mark hides nothing');
  // One visit moved by hand, and back; and everything is still there
  await from(test,'log.visit',{visit:theirs.id,own:true});assert.ok(!(await from(test,'log.list')).visits.some(row=>row.id===theirs.id));await from(test,'log.visit',{visit:theirs.id,own:false});assert.ok((await from(test,'log.list')).visits.some(row=>row.id===theirs.id));
  list=await from(test,'log.list',{mine:true});assert.ok(list.visits.filter(row=>row.own).length>=2&&list.acts.some(row=>row.detail==='STOCK')&&list.acts.some(row=>row.detail==='CASHIERS'));assert.ok(db(open=>open.prepare('SELECT COUNT(*) AS n FROM visits').get().n)>=every,'Nothing is deleted');
  await from(test,'log.mine',{stop:list.devices[0].id});assert.equal((await from(test,'log.list')).devices.length,0);checks+=20;
  // A database from before this: what is there stays, and is told apart by person, place and time
  db(open=>open.exec("DROP INDEX acts_visit; ALTER TABLE acts DROP COLUMN visit; ALTER TABLE acts DROP COLUMN own; ALTER TABLE visits DROP COLUMN own; ALTER TABLE signs DROP COLUMN own"),true);
  const old=await from(test,'log.list');assert.ok(old.visits.length>=every&&old.visits.find(row=>row.id===theirs.id).steps>=2);checks+=2;
 }

 // Clearing: not by mistake, with a copy, and only what was asked
 for(const wrong of [{what:'x'},{name:'fresh & co'},{name:''},{password:'wrong'},{password:''},{what:undefined}])await go(app,'clear',{what:'documents',name:'Fresh & Co',password:keys.admin,...wrong},400);const before=counts([...PAST,...KEPT]);assert.ok(before.documents>=4&&before.entries&&before.stock,JSON.stringify(before));
 const {copy}=await go(app,'clear',{what:'documents',name:' Fresh & Co ',password:keys.admin});assert.ok(existsSync(copy));assert.equal(statSync(copy).mode&0o777,0o600);assert.deepEqual(counts([...PAST,...KEPT],copy),before,'The copy has everything');
 const after=counts([...PAST,...KEPT]);for(const name of PAST)assert.equal(after[name],0,name);for(const name of KEPT)assert.equal(after[name],before[name],name);assert.equal((await go(app,'boot')).state,'ready','Still signed in');assert.equal((await go(app,'home')).sales.month,'0.0000');
 assert.equal(await sell(),first,'Numbers start again from 1');
 await go(app,'links.make',{user:people.cashier.id,days:'3'});const old=app.other(app.cookie),reply=await go(app,'clear',{what:'all',name:'Fresh & Co',password:keys.admin});assert.ok(existsSync(reply.copy)&&reply.copy!==copy);const left=counts([...PAST,...KEPT,'sessions','links','prefs','failures']);assert.ok(Object.values(left).every(n=>n===0),JSON.stringify(left));
 assert.equal((await go(old,'boot')).state,'setup');await go(old,'users.list',{},409);await made();assert.equal((await go(app,'boot')).state,'ready');await go(byPassword,'users.list',{},401);
 return said;
}
try{
 const keys={admin:secret(),other:secret()},one=await flow(await start('react',3497,'react'),keys),two=await flow(await start('python',3498,'python'),keys);
 assert.equal(one.length,two.length);one.forEach((answer,at)=>assert.deepEqual(two[at],answer,`Both versions give the same answer to ${answer[0]}`));
 console.log(`PASS: ${checks} answers on starting fresh, links and who may talk to the app, the same in both versions`);
}finally{stop()}
