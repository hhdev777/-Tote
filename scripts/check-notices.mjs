// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The orders of branches from the head office, and the notifications: under the bell, on phones and by email, in both versions.
//   npm run build && npm test
// The phone maker and the mail server are pretend ones on this computer: nothing leaves it.
import assert from 'node:assert/strict';
import {createPublicKey,verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createServer as listen} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';

process.env.TOTE_PUSH_TEST='1';process.env.TOTE_MAIL_PASSWORD=secret();
const roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles,woken=[],letters=[];let checks=0;
const maker=createServer((asked,answer)=>{woken.push({path:asked.url,headers:asked.headers});asked.resume();answer.statusCode=asked.url.includes('gone')?410:201;answer.end()});
const post=listen(socket=>{let heard='',inside=false,to='';socket.write('220 ready\r\n');socket.on('error',()=>{});socket.on('data',part=>{heard+=part;for(;;){
 if(inside){const end=heard.indexOf('\r\n.\r\n');if(end<0)return;letters.push({to,text:heard.slice(0,end)});heard=heard.slice(end+5);inside=false;socket.write('250 kept\r\n');continue}
 const end=heard.indexOf('\r\n');if(end<0)return;const line=heard.slice(0,end);heard=heard.slice(end+2);
 if(/^EHLO/i.test(line))socket.write('250-pretend\r\n250 AUTH PLAIN LOGIN\r\n');else if(/^AUTH/i.test(line))socket.write('235 ok\r\n');else if(/^RCPT/i.test(line)){to=/<(.*)>/.exec(line)[1];socket.write('250 ok\r\n')}else if(/^DATA/i.test(line)){inside=true;socket.write('354 go\r\n')}else if(/^QUIT/i.test(line)){socket.write('221 bye\r\n');socket.end()}else socket.write('250 ok\r\n')}})});
const until=async(test,what)=>{for(let n=0;n<200;n++){if(await test())return;await new Promise(done=>setTimeout(done,50))}assert.fail(what)};
async function flow(app,keys,ports){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(time|made|until)":[1-9]\d*/g,'"$1":1').replace(/"key":"[0-9a-f]{64}"/,'"key":"x"').replace(/"publicKey":"[^"]+"/,'"publicKey":"x"').replace(/"token":"[0-9a-f]{64}"/,'"token":"x"').replace(/"(now|expires)":[1-9]\d+/g,'"$1":1'))]);return body};
 const create=(who,kind,rest,status)=>go(who,'create',{kind,...rest},status).then(body=>body.document),db=(work,write)=>{const open=new DatabaseSync(app.path,{readOnly:!write,timeout:5000});try{return work(open)}finally{open.close()}},day=(n=0)=>new Date(Date.now()+n*864e5).toLocaleDateString('sv-SE');
 const full=company({...accounts,name:'Branches'}),sites=[['T1','North'],['HQ','Capital'],['T3','South']].map(([code,name])=>({code,name,region:name}));
 await go(app,'setup',{company:{...full,headOffice:'ZZ'},administrator:{name:'Test Admin',username:'admin',password:keys.admin},sites},400);await go(app,'setup',{company:full,administrator:{name:'Test Admin',username:'admin',password:keys.admin},sites,categories:[{code:'FOOD',name:'Food',group:'Grocery'}]});
 const people={};for(const [name,role,where] of [['buyer','Purchasing',['T1']],['south','Purchasing',['T3']],['keeper','Warehouse',['HQ']],['taker','Warehouse',['T1']],['sales','Sales',['T1']]]){await go(app,'users.save',{user:{username:name,name:'Test '+name,role,permissions:roles[role],sites:where,active:true,password:keys.other}});people[name]=app.other();await go(people[name],'signin',{username:name,password:keys.other})}
 const {buyer,south,keeper,taker,sales}=people;
 await go(app,'suppliers.save',{record:{code:'S1',name:'Supplier',active:true},isNew:true});await go(app,'customers.save',{record:{code:'C1',name:'Shop',active:true,limit:'900000000'},isNew:true});
 for(const [code,more] of [['RICE',{boxUnit:'BAG',boxSize:'10'}],['MILK',{expiry:true}],['HELP',{stock:false}]])await go(app,'products.save',{record:{code,name:code,category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true,...more},isNew:true});
 await create(app,'stockin',{site:'HQ',description:'Start',lines:[{product:'RICE',quantity:'100'},{product:'MILK',quantity:'5',lot:'A',expiry:day(200)},{product:'MILK',quantity:'5',lot:'B',expiry:day(300)}]});

 // ---- Orders of branches
 const lines=[{product:'RICE',pack:'box',quantity:'3'},{product:'MILK',quantity:'4'}],outside=await create(buyer,'porder',{site:'T1',party:'S1',lines:[{product:'RICE',quantity:'1',grossPrice:'60'}]});assert.equal(outside.party,'S1','Without a head office every branch buys from suppliers');
 await go(app,'company.save',{company:{...full,headOffice:'ZZ'}},400);await go(app,'company.save',{company:{...full,headOffice:'HQ'}});assert.deepEqual((({headOffice,headOfficeName})=>[headOffice,headOfficeName])((await go(buyer,'boot')).company),['HQ','Capital']);
 for(const wrong of [{lines:[]},{lines:[{product:'RICE',quantity:'0'}]},{lines:[{product:'HELP',quantity:'1'}]},{lines:[{product:'NONE',quantity:'1'}]},{lines:[{product:'RICE',pack:'box',quantity:'0.33333'}]}])await create(buyer,'porder',{site:'T1',lines,...wrong},400);
 const order=await create(buyer,'porder',{site:'T1',party:'S1',lines});assert.deepEqual([order.party,order.from,order.partyName,order.total,order.lines[0].unit,order.category],['','HQ','Capital (head office)','0.0000','BAG','Head office']);
 assert.equal((await create(app,'porder',{site:'HQ',party:'S1',lines:[{product:'RICE',quantity:'5',grossPrice:'60'}]})).party,'S1','The head office orders from its suppliers');await create(app,'porder',{site:'HQ',lines},400);
 // Seen by the branch and the head office, and by no other branch
 for(const [who,total] of [[app,3],[buyer,2],[south,0]])assert.equal((await go(who,'documents.list',{kind:'porder'})).total,total);await go(south,'documents.get',{kind:'porder',number:order.number},403);
 const at=async(code,site)=>(await go(app,'stock.list',{sites:[site]})).stock.find(row=>row.code===code);assert.equal((await at('RICE','T1')).coming,'31.0000');assert.deepEqual([(await at('RICE','HQ')).ordered,(await at('RICE','HQ')).available,(await at('RICE','HQ')).coming],['30.0000','70.0000','5.0000']);
 // It is not received, invoiced or paid like the order of a supplier
 await create(app,'receipt',{order:order.number,lines:[{line:1,quantity:'1'}]},400);await create(app,'pinvoice',{order:order.number},400);await create(app,'ppayment',{order:order.number,amount:'1'},400);
 for(const kind of ['receipt','ppayment'])assert.ok(!(await go(app,'choices',{kind})).from.some(one=>one.number===order.number));
 // Changed only by the branch, while nothing was sent
 await create(buyer,'porder',{number:order.number,lines},403);const changed=await create(app,'porder',{number:order.number,lines:[{product:'RICE',pack:'box',quantity:'4'},lines[1]]});assert.equal(changed.lines[0].quantity,'4.0000');assert.equal(changed.from,'HQ');
 const waiting=(await go(keeper,'choices',{kind:'transfer'})).from;assert.deepEqual(waiting.map(one=>[one.number,one.site,one.to,one.partyName,one.lines.length]),[[order.number,'HQ','T1','North',2]]);assert.equal((await go(keeper,'alerts')).now.branches,1);assert.equal((await go(taker,'alerts')).now.branches,0);
 await create(taker,'transfer',{order:order.number,lines:[{line:1,quantity:'1'}]},403);for(const wrong of [{lines:[{line:1,quantity:'5'}]},{lines:[{line:3,quantity:'1'}]},{lines:[{line:2,quantity:'1',lot:'NONE'}]},{order:outside.number,lines:[{line:1,quantity:'1'}]}])await create(app,'transfer',{order:order.number,...wrong},400);
 const sent=await create(keeper,'transfer',{order:order.number,site:'T3',to:'T3',lines:[{line:1,quantity:'1'},{line:2,quantity:'2',lot:'b'}]});assert.deepEqual([sent.site,sent.to,sent.order,sent.lines[0].size],['HQ','T1',order.number,10],'It goes from the head office to the branch that ordered, whatever is typed');
 assert.equal((await at('RICE','T1')).quantity,'10.0000');assert.equal((await at('RICE','T1')).coming,'31.0000');assert.equal((await at('RICE','HQ')).ordered,'30.0000');assert.deepEqual((await go(app,'documents.get',{kind:'transfer',number:sent.number})).document.lines[1].lots.map(lot=>lot.lot),['B']);
 for(const who of [app,keeper])for(const [kind,number] of [['porder',order.number],['transfer',sent.number]])if(who===app||kind==='transfer')assert.deepEqual((await go(who,'documents.get',{kind,number})).related.map(one=>one.kind),who===app||roles.Warehouse.includes('porders.view')?['porder','transfer']:['transfer']);
 await create(app,'porder',{number:order.number,lines},400);await go(buyer,'delete',{kind:'porder',number:order.number},(await go(app,'delete',{kind:'porder',number:order.number},400),roles.Purchasing.includes('porders.delete')?400:403));
 await create(keeper,'transfer',{order:order.number,lines:[{line:1,quantity:'3'}]});await go(app,'close',{kind:'porder',number:order.number});await create(keeper,'transfer',{order:order.number,lines:[{line:2,quantity:'1'}]},400);assert.equal((await go(keeper,'alerts')).now.branches,0);assert.equal((await at('MILK','T1')).coming,'0.0000');
 // From a request of the branch, and taken back
 const wish=await create(buyer,'request',{site:'T1',lines:[{product:'RICE',quantity:'2'}]}),asked=await create(buyer,'porder',{first:wish.number,lines:[{product:'RICE',quantity:'2'}]});assert.equal(asked.from,'HQ');await create(buyer,'porder',{first:wish.number,lines:[{product:'RICE',quantity:'2'}]},400);await go(app,'delete',{kind:'porder',number:asked.number});assert.equal((await go(app,'documents.get',{kind:'request',number:wish.number})).document.order,'');
 for(const by of ['supplier','customer'])assert.deepEqual((await go(app,'aged',{by})).parties,[]);await go(app,'dashboard',{area:'purchasing',span:'month'});await go(app,'home');
 for(const kind of ['porder','transfer'])await go(app,'documents.list',{kind});

 // ---- The bell: each person keeps, clears, deletes and puts off their own
 const bill=async()=>{const sold=await create(sales,'order',{site:'T1',party:'C1',category:'Normal',lines:[{product:'RICE',quantity:'1',grossPrice:'100'}]}),moved=await create(taker,'delivery',{order:sold.number,lines:[{line:1,quantity:'1'}]});await go(taker,'validate',{number:moved.number});return create(app,'invoice',{move:moved.number})};
 for(let n=0;n<4;n++)await bill();const bell=async(view,who=app)=>(await go(who,'alerts',view?{view}:{})),ids=async(view,who)=>(await bell(view,who)).events.map(event=>event.id),act=(what,item,more={},status,who=app)=>go(who,'alerts.do',{what,item,...more},status),soon=()=>Math.floor(Date.now()/1000)+3600;
 assert.ok((await bell('',keeper)).events.every(event=>event.type==='Branch order'&&event.partyName==='North')&&(await ids('',keeper)).length===2,'The head office is told what a branch orders');assert.ok(!(await bell('',taker)).events.some(event=>event.type==='Branch order'));
 const all=await ids(),[a,b,c,d]=all;assert.ok(all.length>=4);for(const [what,item,more] of [['clear','x'],['clear','e0'],['clear','n:other'],['snooze','e'+a],['snooze','e'+a,{until:1}],['snooze','e'+a,{until:soon()+91*86400}],['throw','e'+a],['keep','n:short'],['clearAll','',{to:-1}]])await act(what,item,more,400);
 await act('clear','e'+a);assert.ok(!(await ids()).includes(a));assert.ok((await ids('cleared')).includes(a));await act('restore','e'+a);assert.ok((await ids()).includes(a));
 await act('snooze','e'+b,{until:soon()});assert.ok(!(await ids()).includes(b));assert.deepEqual(await ids('snoozed'),[b]);assert.equal((await bell()).snoozed,1);
 await act('delete','e'+c);assert.ok(!(await ids()).includes(c)&&!(await ids('cleared')).includes(c));assert.ok((await go(app,'events.list',{})).events.some(event=>event.id===c),'The activity report keeps the work of the company');
 await act('keep','e'+d);await act('clearAll','',{to:a,counts:{}});assert.deepEqual(await ids(),[d],'What is kept stays');assert.deepEqual(await ids('snoozed'),[b],'What is put off stays');assert.ok((await ids('cleared')).includes(a));
 await act('deleteAll','');assert.deepEqual(await ids('cleared'),[]);assert.deepEqual(await ids(),[d]);const next=await bill();assert.equal((await bell()).events[0].number,next.number,'What comes later is new again');
 db(open=>open.exec("UPDATE notices SET until = 1000 WHERE state = 'snoozed'"),true);assert.ok((await ids()).includes(b),'It comes back by itself');assert.ok((await bell()).unread>=1);
 assert.equal((await ids('',sales)).length,5,'What one person clears stays for the others');
 // They leave by themselves, but not what is kept
 const shape={keep:1,email:'',mail:false,own:false,kinds:['invoices','orders','discounts','signs']};for(const wrong of [{keep:2},{mail:true},{email:'x'}])await go(app,'notices.save',{choices:{...shape,...wrong}},400);await go(app,'notices.save',{choices:shape});
 db(open=>open.exec('UPDATE events SET time = time - 172800'),true);assert.deepEqual((await ids()).filter(id=>id!==b),[d]);await go(app,'notices.save',{choices:{...shape,keep:0}});assert.ok((await ids()).length>2);
 // What needs doing comes back when there is more of it
 const short=async()=>{const got=await bell();return got.now.short>0&&!got.hidden.some(row=>row.item==='short'&&(row.snoozed||row.count>=got.now.short))},least=minimums=>go(app,'products.save',{record:{code:'RICE',name:'RICE',category:'FOOD',unit:'UN',boxUnit:'BAG',boxSize:'10',price:'100',purchasePrice:'60',stock:true,active:true,minimums}});
 await least({T3:'5'});assert.ok(await short());await act('clear','n:short',{count:1});assert.ok(!await short());await least({T3:'5',T1:'900'});assert.ok(await short(),'One more');await act('clear','n:short',{count:2});await least({T3:'5'});assert.ok(!await short());await least({T3:'5',T1:'900'});assert.ok(await short(),'It had gone down first');await act('snooze','n:short',{until:soon()});assert.ok(!await short());await act('restore','n:short');assert.ok(await short());

 // ---- On a phone, also when the app is closed
 const phone=`http://127.0.0.1:${ports.maker}/${app.port}/phone`,shown=await go(app,'notices.get');assert.equal(shown.mailReady,false);assert.ok(!('signs' in shown.kinds)&&!(await go(sales,'notices.get')).kinds.includes('signs'));await go(app,'notices.test',{},400);
 for(const endpoint of ['https://evil.example.com/x','http://127.0.0.1/x','file:///etc/passwd','',null,'http://169.254.169.254/latest'])await go(app,'device.add',{endpoint,name:'x'},400);
 const {key}=await go(app,'device.add',{endpoint:phone,name:'Test phone'}),mine=()=>woken.filter(one=>one.path.startsWith(`/${app.port}/`));assert.ok(!db(open=>JSON.stringify(open.prepare('SELECT * FROM devices').all())).includes(key),'Only a digest is kept');assert.equal((await go(app,'notices.get')).devices[0].name,'Test phone');
 await go(app,'notices.test');await until(()=>mine().length===1,'The phone was not woken');const [,token,given]=/^vapid t=([^,]+), k=(.+)$/.exec(mine()[0].headers.authorization),[head,claims,seal]=token.split('.'),raw=Buffer.from(given,'base64url');assert.equal(given,shown.publicKey);
 assert.ok(verify('sha256',Buffer.from(`${head}.${claims}`),{key:createPublicKey({key:{kty:'EC',crv:'P-256',x:raw.subarray(1,33).toString('base64url'),y:raw.subarray(33).toString('base64url')},format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(seal,'base64url')),'The signature of the app');
 const said1=JSON.parse(Buffer.from(claims,'base64url'));assert.equal(said1.aud,`http://127.0.0.1:${ports.maker}`);assert.ok(said1.exp>Date.now()/1000&&said1.exp<Date.now()/1000+86400);
 const device=app.other(),read=(rest={},status)=>go(device,'device.read',{key,...rest},status);assert.deepEqual((await read()).notices.map(one=>one.title),['Tote notifications work']);assert.equal((await read()).again,true);for(const wrong of ['',null,'0'.repeat(64),key.toUpperCase()])await read({key:wrong},401);await go(device,'users.list',{key},401);
 // What oneself does is not told; what others do is, at once
 await go(app,'notices.save',{choices:{...shape,keep:30}});const own=await create(app,'porder',{site:'T1',lines});assert.equal(mine().length,1);const others=await create(buyer,'porder',{site:'T1',lines});await until(()=>mine().length===2,'An order of a branch wakes the phone');
 const heard=(await read()).notices;assert.equal(heard.length,1);assert.equal(heard[0].title,`North orders from the head office: ${others.number}`);assert.match(heard[0].query,/^\?screen=PURCHASE_ORDERS&number=/);assert.ok(own.number);
 await go(device,'device.do',{key,what:'clear',item:heard[0].item});assert.ok((await ids('cleared')).includes(Number(heard[0].item.slice(1))));await go(device,'device.do',{key,what:'snooze',item:heard[0].item});assert.ok((await ids('snoozed')).includes(Number(heard[0].item.slice(1))));await go(device,'device.do',{key,what:'snooze',item:'x'},400);
 await go(app,'notices.save',{choices:{...shape,keep:30,kinds:['invoices']}});await create(buyer,'porder',{site:'T1',lines});await new Promise(done=>setTimeout(done,300));assert.equal(mine().length,2,'Only what was chosen');await go(app,'notices.save',{choices:{...shape,keep:30}});
 // A sign of copying wakes the phone of the owner, and of nobody else: not of another administrator who asked for it either
 {
  const partner=app.other();await go(app,'users.save',{user:{username:'partner',name:'Partner',role:'Administrator',permissions:[],sites:[],active:true,password:keys.other}});await go(partner,'signin',{username:'partner',password:keys.other});
  const {key:theirs}=await go(partner,'device.add',{endpoint:phone+'/partner',name:'Partner'}),before=mine().length;await go(partner,'notices.save',{choices:{...shape,own:true}});await read();
  await go(sales,'log.note',{what:'source'});await until(()=>mine().length>before,'The owner is told');await new Promise(done=>setTimeout(done,300));
  assert.ok(mine().slice(before).every(one=>!one.path.endsWith('/partner')),'Only the owner');assert.deepEqual((await go(device,'device.read',{key:theirs})).notices,[]);assert.ok((await read()).notices.some(one=>one.title==='Asked for the source of the page'));
  await go(partner,'device.remove',{endpoint:phone+'/partner'});await go(partner,'signout');
 }
 // A device that is gone is forgotten; a new password and a stopped link end the others
 await go(app,'device.add',{endpoint:phone+'/gone',name:'Old'});await go(app,'notices.test');await until(()=>db(open=>open.prepare('SELECT count(*) AS n FROM devices').get().n)===1,'The device that is gone is forgotten');
 const list=(await go(app,'users.list')).users,person=list.find(user=>user.username==='south'),link=await go(app,'links.make',{user:person.id,days:'1'}),guest=app.other();await go(guest,'signin.link',{link:link.token});await go(guest,'device.add',{endpoint:phone+'/guest',name:'Guest'});await go(guest,'notices.save',{choices:{...shape,email:'guest@example.test',mail:true}},400);
 await go(app,'links.stop',{user:person.id});assert.equal(db(open=>open.prepare('SELECT count(*) AS n FROM devices').get().n),1,'It ends with the link');
 // Nobody has the app open: the clock tells what the calendar changed, and what was put off comes back
 await go(app,'notices.save',{choices:{...shape,keep:30,kinds:['stock']}});await read();await act('snooze','e'+d,{until:soon()});db(open=>open.exec("DELETE FROM notices WHERE item = '*checked' OR item LIKE 'w:%'; UPDATE notices SET until = 1000 WHERE state = 'snoozed'"),true);
 for(let n=0,told=[];;n++){assert.ok(n<90,'The clock told nothing: '+told);await new Promise(done=>setTimeout(done,500));told.push(...db(open=>open.prepare("SELECT title FROM outbox ORDER BY id DESC LIMIT 5").all()).map(row=>row.title));if(told.some(title=>/below (its|their) minimum/.test(title))&&told.some(title=>/^Invoice /.test(title)))break}
 await go(app,'device.remove',{endpoint:phone});await read({},401);await go(buyer,'device.add',{endpoint:phone+'/buyer',name:'Buyer'});await go(buyer,'password.change',{current:keys.other,password:keys.next});assert.equal(db(open=>open.prepare('SELECT count(*) AS n FROM devices').get().n),0,'It ends with the password');

 // ---- By email
 const mail={on:true,host:'127.0.0.1',port:String(ports.post),security:'None',user:'mailer',from:'tote@example.test',copy:'',customers:false};await go(app,'company.save',{company:{...full,headOffice:'HQ',mail:{...mail,customers:true}}});assert.equal((await go(keeper,'notices.get')).mailReady,false);await go(app,'company.save',{company:{...full,headOffice:'HQ',mail:{...mail,people:true}}});
 const box=`keeper${app.port}@example.test`,got=()=>letters.filter(letter=>letter.to===box);await go(keeper,'notices.save',{choices:{keep:30,email:box,mail:true,own:false,kinds:['orders']}});await create(app,'porder',{site:'T1',lines});await until(()=>got().length===1,'The email did not arrive');assert.ok(/North orders/.test(got()[0].text)||/=\?utf-8/i.test(got()[0].text));
 await go(keeper,'signout');await create(app,'porder',{site:'T3',lines});await until(()=>got().length===2,'It also comes when the person is not signed in');
 return said;
}
try{
 await Promise.all([maker,post].map(server=>new Promise(done=>server.listen(0,'127.0.0.1',done))));const ports={maker:maker.address().port,post:post.address().port},keys={admin:secret(),other:secret(),next:secret()};
 const [react,python]=await Promise.all([start('react',3487,'react'),start('python',3488,'python')]),[one,two]=await Promise.all([flow(react,keys,ports),flow(python,keys,ports)]),same=answer=>JSON.parse(JSON.stringify(answer).replaceAll('3487','port').replaceAll('3488','port'));
 assert.equal(one.length,two.length);one.forEach((answer,at)=>assert.deepEqual(same(two[at]),same(answer),`Both versions give the same answer to ${answer[0]}`));
 console.log(`PASS: ${checks} answers on orders of branches and notifications, the same in both versions`);
}finally{stop();maker.close();post.close()}
