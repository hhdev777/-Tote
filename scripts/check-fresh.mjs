// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Starting fresh, the links that sign one person in, and who may talk to the app, in both versions.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {request} from 'node:http';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';

const access=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8'));let checks=0;
const PAST=['documents','movements','stock','costs','sales','entries','events','counters','counting','periods','mails','notices','outbox'],KEPT=['company','users','visits','sites','products','customers','suppliers','categories','accounts','currencies','prices'];
async function flow(app,keys){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(now|made|expires|used|time)":[1-9]\d*/g,'"$1":1').replace(/"token":"[0-9a-f]{64}"/,'"token":"x"').replace(/"(last|first|seconds|started|hits|id)":\d+/g,'"$1":1').replace(/"copy":"[^"]*"/,'"copy":"x"'))]);return body};
 const db=(work,write)=>{const open=new DatabaseSync(app.path,{readOnly:!write});try{return work(open)}finally{open.close()}},counts=(names,path=app.path)=>{const open=new DatabaseSync(path,{readOnly:true});try{return Object.fromEntries(names.map(name=>[name,open.prepare(`SELECT COUNT(*) AS n FROM ${name}${name==='notices'?' WHERE user > 0':''}`).get().n]))}finally{open.close()}};
 const made=async()=>go(app,'setup',{company:company({...accounts,name:'Fresh & Co'}),administrator:{name:'Test Admin',username:'admin',password:keys.admin},categories:[{code:'FOOD',name:'Food',group:'Grocery'}]});await made();
 for(const [name,role] of [['cashier','Cashier'],['sales','Sales'],['gone','Sales']])await go(app,'users.save',{user:{username:name,name:'Test '+name,role,permissions:access.roles[role],sites:['T1'],active:name!=='gone',password:keys.other}});
 const people=Object.fromEntries((await go(app,'users.list')).users.map(user=>[user.username,user]));
 await go(app,'customers.save',{record:{code:'C1',name:'Shop',active:true},isNew:true});await go(app,'products.save',{record:{code:'P1',name:'Rice',category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true},isNew:true});await go(app,'currencies.save',{record:{code:'EUR',name:'Euro',active:true,rates:[{from:'2020-01-01',rate:'2'}]},isNew:true});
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
