// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The whole flow in both versions: company, people, permissions, taxes, stock, sales, purchasing and accounting.
//   npm run build && npm test
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';

const access=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')),{roles}=access;
let checks=0;
/** One run through the app. Gives every answer, so that the two versions can be compared. */
async function flow(app,keys){
 const said=[],go=async(who,action,rest,status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"time":\d+/g,'"time":0'))]);return body};
 const deny=(who,action,rest)=>go(who,action,rest,403);

 // Before there is a company
 await go(app,'boot',{});assert.equal(said[0][2].state,'setup');await go(app,'signin',{username:'a',password:'b'},409);await go(app,'customers.list',{},409);
 const administrator={name:'Test Admin',username:'Admin',password:keys.admin};
 for(const wrong of [{name:' '},{country:'ZZ'},{currency:'ABC'},{fiscalYearStart:'31/02'},{fiscalYearStart:'1/1'},{site:'TOOLONG'},{email:'x'},{logo:'data:image/svg+xml;base64,PHN2Zz4='},{logo:'data:image/png;base64,AAAA'},{prefixes:{...company().prefixes,order:'Q'}},{bankAccount:'a b'},{prefixes:{}},{name:'x'.repeat(81)}])await go(app,'setup',{company:company(wrong),administrator},400);
 await go(app,'setup',{company:company(),administrator:{...administrator,password:'short'}},400);
 const sites=[{code:'T1',name:'First',region:'West'},{code:'T2',name:'Second',region:'North'},{code:'T3',name:'Third',region:'North'}],categories=[{code:'FOOD',name:'Food',group:'Grocery'},{code:'CARE',name:'Care',group:'Non-Grocery'}];
 for(const wrong of [{sites:sites.slice(1)},{sites:[sites[0],sites[0]]},{sites:[{code:'TOOLONG',name:'x'}]},{categories:[{code:'X',name:'X',group:'Other'}]}])await go(app,'setup',{company:company(),administrator,sites,categories,...wrong},400);
 await go(app,'setup',{company:company({name:' شركة تجريبية ',address:'Line 1\nLine "2"',logo:'data:image/png;base64,'+Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,13,10,26,10]),Buffer.alloc(20)]).toString('base64')}),administrator,sites,categories});
 await go(app.other(),'setup',{company:company(),administrator},409);
 const ready=await go(app,'boot',{});assert.equal(ready.state,'ready');assert.equal(ready.company.name,'شركة تجريبية');assert.equal(ready.user.role,'Administrator');
 await go(app.other(),'company.get',{},401);

 // People
 const people={};
 for(const role of ['Sales','Cashier','Accounts','Warehouse','Purchasing']){await go(app,'users.save',{user:{username:role,name:'Test '+role,role,permissions:role==='Sales'?[...roles.Sales,'discounts.validate']:role==='Cashier'?[...roles.Cashier,'orders.create']:roles[role]/* So this cashier also sees orders on credit */,active:true,password:keys[role]}});people[role]=app.other();await go(people[role],'signin',{username:role.toUpperCase(),password:keys[role]})}
 const {Sales,Cashier,Accounts,Warehouse}=people;
 await go(app,'users.save',{user:{username:'manager',name:'Test manager',role:'Branch admin',permissions:roles['Branch admin'],active:true,password:keys.Sales}});const Chief=app.other();await go(Chief,'signin',{username:'manager',password:keys.Sales});
 await go(app,'users.save',{user:{username:'sales',name:'Twice',role:'Sales',permissions:[],active:true,password:keys.Sales}},400);
 await go(app,'users.save',{user:{username:'x1x',name:'Wrong',role:'Sales',permissions:['everything'],active:true,password:keys.Sales}},400);
 for(const who of Object.values(people))for(const [action,rest] of [['users.list',{}],['users.save',{user:{id:1,role:'Administrator'}}],['company.get',{}],['company.save',{company:company()}],['sites.list',{}],['sites.save',{record:{code:'T1',name:'x'}}]])await deny(who,action,rest);


 const day=(n=0)=>new Date(Date.now()+n*864e5).toLocaleDateString('sv-SE'),create=(who,kind,rest,status=200)=>go(who,'create',{kind,...rest},status).then(body=>body.document),act=(who,action,kind,number,status=200)=>go(who,action,{kind,number},status),get=(kind,number)=>go(app,'documents.get',{kind,number}).then(body=>body.document);
 const stock=async code=>(await go(app,'stock.list',{})).stock.find(row=>row.code===code&&row.site==='T1').quantity;

 // Taxes: the rule of the customer crossed with the level of the product, and the latest rate that has started
 const tax={code:'T1',name:'Test tax',active:true,rates:[{from:day(-10),rate:'11'},{from:'2020-01-01',rate:'5'},{from:day(10),rate:'50'}]};
 for(const wrong of [{rates:[]},{rates:[{from:'2026-02-30',rate:'1'}]},{rates:[{from:'',rate:'1'}]},{rates:[{from:day(),rate:'101'}]},{rates:[{from:day(),rate:'1'},{from:day(),rate:'2'}]}])await go(app,'taxes.save',{record:{...tax,...wrong},isNew:true},400);
 assert.deepEqual((await go(app,'taxes.save',{record:tax,isNew:true})).record.rates.map(line=>line.rate),['5.0000','11.0000','50.0000']);await deny(Accounts,'taxes.save',{record:tax});
 await go(app,'rules.save',{record:{rule:'local',level:'full',tax:'NONE',active:true},isNew:true},400);await go(app,'rules.save',{record:{rule:'local',level:'full',tax:'t1',active:true},isNew:true});await go(app,'rules.save',{record:{rule:'local',level:'full',tax:'T1',active:true},isNew:true},400);await go(Accounts,'rules.list',{});

 // Customers, suppliers and products
 const customer={code:'c1',name:'Some shop',phone:'',email:'',address:'',taxNumber:'',taxRule:'',active:true},product={code:'p1',name:'Some thing',category:'food',unit:'un',price:'10.5',purchasePrice:'6',taxLevel:'',stock:true,negative:false,active:true};
 await deny(Cashier,'customers.save',{record:customer,isNew:true});await go(Sales,'customers.save',{record:customer,isNew:true});await go(Sales,'customers.save',{record:customer,isNew:true},400);
 await go(Chief,'customers.save',{record:{...customer,code:'none'},isNew:false},404);await deny(Sales,'products.save',{record:product,isNew:true});await go(Sales,'customers.save',{record:{...customer,code:'C2',taxRule:'LOCAL'},isNew:true});await go(Sales,'customers.save',{record:{...customer,code:'C3',taxRule:'EXPORT'},isNew:true});
 for(const one of (await go(app,'customers.list')).customers)await go(app,'customers.save',{record:{...one,limit:'900000000'}}); // They may pay later
 await go(app,'products.save',{record:{...product,price:'-1'},isNew:true},400);await go(app,'products.save',{record:{...product,price:'1e3'},isNew:true},400);await go(app,'products.save',{record:product,isNew:true});
 await go(app,'products.save',{record:{...product,code:'P2',name:'Second',price:'0',stock:false},isNew:true});await go(app,'products.save',{record:{...product,code:'OLD',active:false},isNew:true});await go(app,'products.save',{record:{...product,code:'TAXED',taxLevel:'full',negative:true},isNew:true});
 const {Purchasing}=people;await deny(Sales,'suppliers.save',{record:{...customer,code:'S1'},isNew:true});await go(Purchasing,'suppliers.save',{record:{...customer,code:'S1',name:'Some supplier',taxRule:'LOCAL'},isNew:true});

 // Stock comes in and goes out, and does not go below nothing
 const goods=(quantity,product='P1')=>({description:'Opening',lines:[{product,quantity}]});
 await deny(Warehouse,'create',{kind:'stockin',...goods('5')});for(const wrong of [goods('0'),goods('5','P2'),{...goods('5'),description:''},{...goods('5'),date:day(1)},{...goods('5'),date:'yesterday'}])await create(app,'stockin',wrong,400);
 await create(app,'stockin',goods('5'));await create(app,'stockout',goods('6'),400);await create(app,'stockout',goods('1.5'));assert.equal(await stock('P1'),'3.5000');await go(app,'products.save',{record:{...product,stock:false}},400);await go(app,'products.save',{record:{...product,unit:'kg'}},400);
 await act(app,'delete','stockin','x',400);

 // Quote: amounts to 4 decimals, half away from zero
 const line=(more={})=>({product:'P1',quantity:'3',grossPrice:'10.5',discount:'10',...more}),quote=(lines,party='C1')=>({party,lines});
 for(const wrong of [quote([]),quote([line({quantity:'0'})]),quote([line({quantity:'-1'})]),quote([line({discount:'101'})]),quote([line({grossPrice:'x'})]),quote([line({quantity:3})]),quote([line({product:'NONE'})]),quote([line({product:'OLD'})]),quote([line()],'NONE'),quote([line({product:'TAXED'})],'C3'),{...quote([line()]),valid:day(-1)}])await create(Sales,'quote',wrong,400);
 await deny(Cashier,'create',{kind:'quote',...quote([line()])});await go(Sales,'choices',{kind:'quote'});await deny(Cashier,'choices',{kind:'quote'});
 let q=await create(Sales,'quote',quote([line()]));assert.equal(q.number,'QT100000001');
 q=await create(Chief,'quote',{number:q.number,valid:day(9),reference:'Changed',...quote([line(),line({product:'P2',quantity:'1.33335',grossPrice:'0.33335',discount:''})])});
 assert.equal(q.lines[0].netPrice,'9.4500');assert.equal(q.lines[0].amount,'28.3500');assert.equal(q.lines[1].quantity,'1.3334');assert.equal(q.lines[1].grossPrice,'0.3334');assert.equal(q.lines[1].amount,'0.4446');assert.equal(q.total,'28.7946');assert.equal(q.tax,'0.0000');
 const spare=await create(Sales,'quote',quote([line()]));
 // What is saved is changed, closed and deleted by those who manage the branch only, even for someone who was given more before
 {const kept=(await go(app,'users.list')).users,full=access.functions.flatMap(one=>one.actions.map(action=>`${one.key}.${action}`)),own=role=>kept.find(one=>one.username===role.toLowerCase());
  for(const role of ['Sales','Accounts','Warehouse','Cashier','Purchasing']){const {user}=await go(app,'users.save',{user:{...own(role),permissions:full}});assert.deepEqual(user.permissions.filter(one=>/\.(modify|delete)$/.test(one)),['registers.modify','counts.modify','currencies.modify']);
   await deny(people[role],'create',{kind:'quote',number:spare.number,...quote([line()])});for(const kind of ['quote','order','delivery','invoice','credit','payment','receipt','pinvoice','expense'])await deny(people[role],'delete',{kind,number:spare.number});await deny(people[role],'close',{kind:'order',number:spare.number});await deny(people[role],'customers.save',{record:{...customer,name:'Changed'}});await go(app,'users.save',{user:own(role)})}
  await create(Chief,'quote',{number:spare.number,...quote([line()])})}
 await deny(Sales,'delete',{kind:'quote',number:spare.number});await act(app,'delete','quote',spare.number);await act(app,'delete','quote',spare.number,404);

 // Order, delivery and return
 await go(app,'company.save',{company:company({currency:'EUR'})},400);
 await go(app,'prefs.save',{key:'tone',value:'navy'});assert.equal((await go(app,'boot')).prefs.tone,'navy');assert.equal((await go(app,'boot')).company.tone,undefined);await go(app,'prefs.save',{key:'tone',value:'x'.repeat(40)},400);await go(app,'prefs.save',{key:'tone',value:null}); // The colour is of the person, not of the company
 await create(Sales,'order',{first:'NONE',category:'Normal'},404);await deny(Warehouse,'create',{kind:'order',first:q.number});await create(Sales,'order',{first:q.number},400);await create(Sales,'order',{first:q.number,category:'Direct invoicing'},400);
 const o=await create(Sales,'order',{first:q.number,category:'Normal'});assert.equal(o.total,q.total);await create(Sales,'order',{first:q.number,category:'Normal'},400);await create(Chief,'quote',{number:q.number,...quote([line()])},400);await act(app,'delete','quote',q.number,400);
 const waiting=await go(Warehouse,'choices',{kind:'delivery'});assert.ok(!/price|total|amount|28\.7946/i.test(JSON.stringify(waiting)),'The warehouse sees no prices');
 for(const [action,rest] of [['documents.list',{kind:'order'}],['documents.get',{kind:'order',number:o.number}],['create',{kind:'payment',order:o.number,amount:'1'}],['create',{kind:'credit',back:'x'}],['choices',{kind:'credit'}],['choices',{kind:'payment'}],['entries.list',{}],['balances',{}]])await deny(Warehouse,action,rest);
 for(const wrong of [[],[{line:0,quantity:'1'}],[{line:3,quantity:'1'}],[{line:true,quantity:'1'}],[{line:1,quantity:'3.1'}],[{line:1,quantity:'0'}],[{line:1,quantity:'1'},{line:1,quantity:'1'}]])await create(Warehouse,'delivery',{order:o.number,lines:wrong},400);
 const gone=await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'3'}]});await create(Chief,'order',{number:o.number,category:'Normal',...quote([line()])},400);await act(app,'delete','order',o.number,400);await act(app,'delete','delivery',gone.number);
 const d=await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'2'},{line:2,quantity:'1.3334'}]});assert.ok(!('amount' in d.lines[0]));await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'1.5'}]},400);
 await deny(Cashier,'create',{kind:'delivery',order:o.number,lines:[{line:1,quantity:'1'}]});await create(app,'invoice',{move:d.number},400);await create(app,'return',{move:d.number,lines:[{line:1,quantity:'1',reason:'x'}]},400);
 assert.equal(await stock('P1'),'3.5000');await deny(Sales,'validate',{number:d.number});await go(Warehouse,'validate',{number:d.number});await go(Warehouse,'validate',{number:d.number},400);assert.equal(await stock('P1'),'1.5000');await act(app,'delete','delivery',d.number,400);
 const back={move:d.number,lines:[{line:1,quantity:'0.5',reason:'Broken'}]};for(const who of Object.values(people))if(who!==Warehouse)await deny(who,'create',{kind:'return',...back});assert.ok(roles.Warehouse.includes('returns.create')&&!roles['Branch admin'].includes('returns.create'),'The warehouse takes the returns');
 // The administrator changes what the warehouse may do, and it works at once
 const all=(await go(app,'users.list',{})).users,warehouse=all.find(user=>user.username==='warehouse');
 const changed=(await go(app,'users.save',{user:{...warehouse,permissions:['returns.create','deliveries.create']}})).user;assert.deepEqual(changed.permissions,['deliveries.view','deliveries.create','returns.view','returns.create']);
 await create(Warehouse,'return',{move:d.number,lines:[{line:1,quantity:'0.5',reason:''}]},400);const back1=await create(Warehouse,'return',back);assert.equal(back1.order,o.number);assert.equal(back1.deducted,true);assert.equal(await stock('P1'),'2.0000');
 await create(Warehouse,'return',{move:d.number,lines:[{line:1,quantity:'1.5001',reason:'x'}]},400);await go(Warehouse,'choices',{kind:'return'});assert.equal((await get('order',o.number)).reduced,'4.7250');
 const again=await create(app,'return',{...back,updateOrder:true});assert.equal((await get('order',o.number)).lines[0].delivered,'1.5000');await act(app,'delete','return',again.number);assert.equal((await get('order',o.number)).lines[0].delivered,'2.0000');assert.equal(await stock('P1'),'2.0000');
 await deny(Warehouse,'products.list',{});

 // The list inquiries: where each document stands, what is left out, and who may see them
 {const list=(by,more={},who=app)=>go(who,'lists',{by,...more}),ordered=(await list('order',{first:o.number,last:o.number})).documents[0];assert.ok('phone' in ordered&&ordered.moves.includes(d.number)&&Array.isArray(ordered.bills));assert.deepEqual([ordered.number,ordered.invoiceState,ordered.lines[0].invoiced],[o.number,'Not invoiced','0.0000']);
  assert.equal((await list('order',{without:[ordered.closing]})).documents.some(row=>row.number===o.number),false);assert.equal((await list('order',{product:'NONE'})).total,0);assert.equal((await list('order',{user:'nobody'})).total,0);await list('order',{sort:'Number'});await list('order',{from:day(1)});
  const sent=(await list('delivery',{first:d.number,last:d.number})).documents[0];assert.equal(sent.returnState,'Partially returned');assert.equal((await list('delivery',{without:['Validated']})).documents.some(row=>row.number===d.number),false);
  assert.ok((await list('return')).documents[0].lines[0].netPrice);assert.ok(!('netPrice' in (await list('return',{},Warehouse)).documents[0].lines[0]),'Someone who may not see orders sees no prices');
  for(const wrong of [{by:'x'},{by:'order',without:'Closed'},{by:'order',without:[1]},{by:'order',from:'x'}])await go(app,'lists',wrong,400);await deny(Warehouse,'lists',{by:'invoice'});await deny(Cashier,'lists',{by:'porder'});for(const by of ['porder','receipt','invoice'])await list(by);}

 // What else is written on a document goes on to the next one; a request can be closed, and then no order is made from it
 // A phone number has 10 digits. The 0 in front is not kept, and nothing shorter or longer is taken
 for(const table of ['customers','suppliers','sites']){const code='T'+table[1].toUpperCase(),one=(phone,isNew=false,status)=>go(app,table+'.save',{record:{code,name:'Phone '+table,active:table!=='sites',phone},isNew},status);
  assert.equal((await one('09099000000',true)).record.phone,'9099000000');assert.equal((await one('0909 900-0000')).record.phone,'9099000000');assert.equal((await one('9099000000')).record.phone,'9099000000');assert.equal((await one('')).record.phone,'');
  for(const wrong of ['909900000','90990000000','0909900000','009099000000','+2349099000000','909900000x','٩٠٩٩٠٠٠٠٠٠','0','-',5])await one(wrong,false,400)}
 {const told=await create(app,'quote',{...quote([line()]),more:{cell:'08000000000',purchaseOrder:'PO-7'}});assert.deepEqual([told.more.cell,told.more.contact1],['8000000000','']);const next=await create(app,'order',{first:told.number,category:'Normal',more:{transport:'Yes',required:day(3)}});assert.deepEqual([next.more.cell,next.more.purchaseOrder,next.more.transport],['8000000000','PO-7','Yes']);
  for(const more of [{what:'x'},{transport:'maybe'},{required:'soon'},{cell:5},{cell:'1'.repeat(61)},{cell:'909900000'},{cell:'90990000000'},[]])await create(app,'order',{category:'Normal',...quote([line()]),more},400);
  const kept=await create(app,'order',{number:next.number,category:'Normal',...quote([line()]),more:{memo:'Ring first'}});assert.deepEqual([kept.more.memo,kept.more.cell],['Ring first','8000000000']);assert.equal((await go(app,'documents.get',{kind:'order',number:next.number})).document.lines[0].base.length>0,true);
  const wish=await create(app,'request',{lines:[{product:'P1',quantity:'1'}]});await deny(Cashier,'close',{kind:'request',number:wish.number});await act(app,'close','request',wish.number);await act(app,'close','request',wish.number,400);await act(app,'close','quote',told.number,400);
  await create(app,'request',{number:wish.number,lines:[{product:'P1',quantity:'2'}]},400);assert.equal((await go(app,'choices',{kind:'porder'})).from.some(one=>one.number===wish.number),false);await create(app,'porder',{first:wish.number,party:'S1',lines:[{product:'P1',quantity:'1',grossPrice:'1'}]},400);await act(app,'delete','request',wish.number);await act(app,'delete','order',next.number);await act(app,'delete','quote',told.number)}

 // The invoice takes the return off; what comes back later needs a credit memo
 await create(app,'invoice',{order:o.number},400);const i=await create(Accounts,'invoice',{move:d.number});assert.equal(i.total,'14.6196');await create(Accounts,'invoice',{move:d.number},400);await go(Accounts,'choices',{kind:'invoice'});
 await create(app,'credit',{back:back1.number},400);const late=await create(app,'return',{move:d.number,lines:[{line:1,quantity:'0.5',reason:'Late'}]});assert.equal(late.deducted,false);await create(app,'return',{...back,updateOrder:true},400);await act(app,'delete','invoice',i.number,400);await go(Chief,'choices',{kind:'credit'});
 await deny(Accounts,'create',{kind:'credit',back:late.number});const c=await create(Chief,'credit',{back:late.number});assert.equal(c.total,'4.7250');await create(Chief,'credit',{back:late.number},400);await act(app,'delete','return',late.number,400);await create(Chief,'credit',{bill:i.number,lines:[{line:1,quantity:'1.1'}]},400);
 const c2=await create(Chief,'credit',{bill:i.number,lines:[{line:1,quantity:'1'}]});await act(app,'delete','credit',c2.number);assert.equal((await get('invoice',i.number)).lines[0].credited,'0.5000');

 // Posting needs the accounts, and a posted document stays
 await act(Accounts,'post','invoice',i.number,400);await go(app,'company.save',{company:company(accounts)});assert.equal((await go(Accounts,'accounts.list',{})).accounts.length,7);await deny(Cashier,'post',{kind:'invoice',number:i.number});
 await act(Accounts,'post','invoice',i.number);await act(Accounts,'post','invoice',i.number,400);await act(app,'delete','invoice',i.number,400);await deny(Accounts,'post',{kind:'credit',number:c.number});await act(Chief,'post','credit',c.number);await act(app,'post','quote',q.number,400);
 // 28.7946 less the two returns of 4.7250 leaves 19.3446 to pay
 for(const amount of ['0','-1','19.3447','x'])await create(Cashier,'payment',{order:o.number,amount},400);await deny(Sales,'create',{kind:'payment',order:o.number,amount:'1'});await deny(Accounts,'create',{kind:'payment',order:o.number,amount:'1'});
 const p=await create(Cashier,'payment',{order:o.number,amount:'10',reference:'Slip 1'});assert.equal(p.posted,false);await deny(Cashier,'post',{kind:'payment',number:p.number});assert.equal((await act(Accounts,'post','payment',p.number)).document.entry,'ET100000001');await go(Cashier,'choices',{kind:'payment'});await create(Cashier,'payment',{order:o.number,amount:'9.3446'});await create(Cashier,'payment',{order:o.number,amount:'0.0001'},400);
 await create(Chief,'payment',{order:o.number,amount:'1',refund:true},400);await deny(Cashier,'close',{kind:'order',number:o.number});await act(Chief,'close','order',o.number);await act(Chief,'close','order',o.number,400);await create(app,'delivery',{order:o.number,lines:[{line:1,quantity:'1'}]},400);
 // Only the branch admin pays back: made, posted and deleted
 assert.ok((await go(Cashier,'choices',{kind:'payment'})).from.every(one=>!one.refund));await deny(Cashier,'create',{kind:'payment',order:o.number,amount:'9.45',refund:true});await deny(Cashier,'bank.open',{way:'out'});await go(Cashier,'bank.open',{way:'in'});
 assert.equal((await go(Chief,'choices',{kind:'payment'})).from[0].refund,true);await create(Chief,'payment',{order:o.number,amount:'9.4501',refund:true},400);const refund=await create(Chief,'payment',{order:o.number,amount:'9.45',refund:true});await deny(Accounts,'post',{kind:'payment',number:refund.number});await act(Chief,'post','payment',refund.number);

 // An order without a quote, with tax, and one that is invoiced at once
 const taxed=await create(Sales,'order',{category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')});assert.equal(taxed.net,'200.0000');assert.equal(taxed.tax,'22.0000');assert.equal(taxed.total,'222.0000');assert.equal(taxed.lines[0].tax,'T1');
 assert.equal((await create(Chief,'order',{number:taxed.number,date:day(-11),category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')})).tax,'10.0000');await create(Chief,'order',{number:taxed.number,category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')});
 const d2=await create(app,'delivery',{order:taxed.number,lines:[{line:1,quantity:'2'}]});await go(app,'validate',{number:d2.number});assert.equal(await stock('TAXED'),'-2.0000');const i2=await create(Accounts,'invoice',{move:d2.number});await act(Accounts,'post','invoice',i2.number);
 const direct=await create(Sales,'order',{category:'Direct invoicing',...quote([line({product:'P2'})])});await create(app,'delivery',{order:direct.number,lines:[{line:1,quantity:'1'}]},400);await act(Chief,'close','order',direct.number,400);const i3=await create(Accounts,'invoice',{order:direct.number});await act(app,'delete','invoice',i3.number);await act(app,'delete','order',direct.number);

 // Purchasing: request, order, receipt, return, invoice, credit memo and payment
 const pr=await create(Purchasing,'request',{lines:[{product:'P1',quantity:'10'}]});await create(Chief,'request',{number:pr.number,lines:[{product:'TAXED',quantity:'10'}]});{const sort=Object.fromEntries((await go(app,'categories.list')).categories.map(one=>[one.code,one.group])),goods=Object.fromEntries((await go(app,'products.list')).products.map(one=>[one.code,sort[one.category]])),offered=(await go(Purchasing,'choices',{kind:'porder'})).products;assert.ok(offered.length&&offered.every(one=>one.group&&one.group===goods[one.code]));assert.ok(!('group' in (await go(app,'choices',{kind:'order'})).products[0]))}
 const po=await create(Purchasing,'porder',{first:pr.number,party:'S1',lines:[{product:'TAXED',quantity:'10',grossPrice:'6'}]});assert.equal(po.total,'66.6000');await create(Chief,'request',{number:pr.number,lines:[{product:'P1',quantity:'1'}]},400);await deny(Purchasing,'create',{kind:'receipt',order:po.number,lines:[{line:1,quantity:'1'}]});
 const bad=await create(app,'receipt',{order:po.number,lines:[{line:1,quantity:'1'}]});await act(app,'delete','receipt',bad.number);const re=await create(app,'receipt',{order:po.number,lines:[{line:1,quantity:'8'}]});assert.equal(await stock('TAXED'),'6.0000');
 await create(app,'preturn',{move:re.number,lines:[{line:1,quantity:'1',reason:'Broken'}]});const pi=await create(Accounts,'pinvoice',{move:re.number,reference:'Their 1'});assert.equal(pi.net,'42.0000');assert.equal(pi.tax,'4.6200');await act(Accounts,'post','pinvoice',pi.number);
 const pb=await create(app,'preturn',{move:re.number,lines:[{line:1,quantity:'2',reason:'Late'}]}),pc=await create(Accounts,'pcredit',{back:pb.number});assert.equal(pc.total,'13.3200');await act(Accounts,'post','pcredit',pc.number);assert.equal(await stock('TAXED'),'3.0000');
 const pp=await create(Accounts,'ppayment',{order:po.number,amount:'33.3'});await act(Accounts,'post','ppayment',pp.number);await act(Chief,'close','porder',po.number);assert.equal((await get('porder',po.number)).reduced,'33.3000');

 // Accounting: a journal of one's own, and balances that add up
 const journal=lines=>({description:'Opening',lines}),pair=[{account:'A300',debit:'5'},{account:'A200',credit:'5'}];
 for(const wrong of [journal([]),journal([pair[0]]),journal([pair[0],{account:'A200',credit:'4'}]),journal([pair[0],{account:'NONE',credit:'5'}]),journal([{account:'A300',debit:'5',credit:'5'},pair[1]]),journal([pair[0],{...pair[1],party:'NOBODY'}]),{lines:pair}])await go(Accounts,'journal',wrong,400);
 await deny(Cashier,'journal',journal(pair));await go(Accounts,'journal',{...journal(pair),date:day(-3)});
 const total=(rows,key)=>rows.reduce((sum,row)=>sum+Math.round(Number(row[key]||0)*1e4),0),{entries}=await go(Accounts,'entries.list',{});assert.equal(total(entries,'debit'),total(entries,'credit'));
 const {balances}=await go(Accounts,'balances',{from:day(-1)});assert.equal(total(balances,'closing'),0);const of=code=>balances.find(row=>row.account===code);
 // Bank: 10 - 9.45 - 33.3, and 5 before the period. Tax: 22 collected, 4.62 less 1.32 deductible.
 assert.equal(of('A300').opening,'5.0000');assert.equal(of('A300').closing,'-27.7500');assert.equal(of('A400').closing,'-22.0000');assert.equal(of('A450').closing,'3.3000');assert.equal(of('A150').closing,'0.0000');
 const people2=(await go(Accounts,'balances',{by:'party'})).balances;assert.equal(people2.find(row=>row.party==='C2').closing,'222.0000');assert.equal(people2.find(row=>row.party==='C2').name,'Some shop');
 const bank=await go(Accounts,'entries.list',{account:'a300',from:day()});assert.equal(bank.opening,'5.0000');assert.equal(bank.closing,'-27.7500');await go(Accounts,'entries.list',{from:'wrong'},400);
 // Each line of a customer or supplier has a match letter: a capital with its date once the lines of the letter come to nothing, small until then
 {const groups=Map.groupBy(entries.filter(row=>row.match),row=>row.match.toUpperCase());let settled=0,still=0;assert.ok(entries.every(row=>/^([A-Z]{3,}|[a-z]{3,})$/.test(row.match)),'Every line has an ID');assert.ok(groups.has('AAA')&&groups.has('AAB'),'The IDs start at three letters');
  // No ID is given twice: one customer or supplier each, one ID a journal, and the invoice, the payment and the credit memo of an order share theirs
  for(const rows of groups.values())assert.ok(new Set(rows.map(row=>row.party).filter(Boolean)).size<=1);for(const rows of Map.groupBy(entries,row=>row.number).values())assert.equal(new Set(rows.map(row=>row.match)).size,1);assert.ok([...groups.values()].some(rows=>['invoice','payment'].every(kind=>rows.some(row=>row.kind===kind))));assert.ok([...groups.values()].some(rows=>['invoice','credit'].every(kind=>rows.some(row=>row.kind===kind))));
  for(const rows of groups.values()){const his=rows.filter(row=>row.party),none=[...Map.groupBy(his,row=>row.account+row.party).values()].every(one=>total(one,'debit')===total(one,'credit'));none?settled++:still++;for(const row of rows){assert.equal(row.match,none?row.match.toUpperCase():row.match.toLowerCase());assert.equal(row.matched,none?(his.length?his:rows).map(one=>one.date).sort().at(-1):'')}}
  assert.ok(settled&&still,`${settled} settled, ${still} open`);const own=await go(Accounts,'entries.account',{account:entries.find(row=>row.party).account});for(const line of own.lines){const same=entries.find(row=>row.number===line.number&&row.line===line.line);if(same)assert.deepEqual([line.match,line.matched],[same.match,same.matched])}}
 // The names of the accounts go to who may see them, and to nobody else
 assert.equal((await go(Accounts,'boot')).accounts.A300,(await go(app,'accounts.list')).accounts.find(one=>one.code==='A300').name);assert.equal((await go(Cashier,'boot')).accounts,undefined);
 // From a line of the ledger one goes on to its document and to its whole journal
 // The reconciliation: each income, expense and tax account against the documents behind it and the journals by hand
 {const got=await go(app,'reconcile',{}),held=Object.fromEntries((await go(app,'balances',{})).balances.map(row=>[row.account,row]));assert.ok(got.accounts.some(row=>row.type==='Income')&&got.accounts.some(row=>row.type==='Expense')&&got.accounts.some(row=>row.type==='Tax'));
  for(const row of got.accounts){assert.equal(Math.abs(Number(row.ledger)),Math.abs(Number(held[row.account]?.closing||0)),row.account);assert.equal(row.difference,'0.0000',`${row.account}: ${JSON.stringify(row)}`)}assert.ok(got.accounts.some(row=>Number(row.hand))&&got.accounts.some(row=>Number(row.documents)));
  assert.ok(got.taxes.length>1);for(const row of got.taxes)assert.ok(Math.abs(Number(row.difference)-(Number(row.charged)-Number(row.due)))<1e-9);assert.ok(got.taxes.some(row=>Number(row.charged)&&row.difference==='0.0000'),JSON.stringify(got.taxes));
  assert.equal(got.accounts.reduce((sum,row)=>sum+row.waiting,0),got.waiting.length);assert.ok(got.accounts.every(row=>row.queries===0));await go(app,'reconcile',{from:day(-1),to:day(),sites:['T2']});await go(app,'reconcile',{from:'x'},400);await deny(Sales,'reconcile');await deny(Warehouse,'reconcile');await go(Accounts,'reconcile',{})}
 const sold=entries.find(row=>row.kind==='invoice');assert.ok(sold,'A line names the kind of its document');assert.ok(entries.every(row=>row.source?row.kind:!row.kind));const ledger=await go(Accounts,'entries.list',{number:sold.number.toLowerCase()});assert.ok(ledger.entries.length>1&&ledger.entries.every(row=>row.number===sold.number));assert.equal(ledger.total,ledger.entries.length);assert.equal(total(ledger.entries,'debit'),total(ledger.entries,'credit'));assert.equal((await go(Accounts,'entries.list',{number:'NONE'})).total,0);
 await go(app,'movements.list',{product:'taxed'});assert.equal((await go(app,'documents.list',{kind:'order',from:day(-30),to:day(-20)})).total,0);
 for(const kind of ['quote','order','delivery','return','invoice','credit','payment','request','porder','receipt','preturn','pinvoice','pcredit','ppayment','stockin','stockout']){await go(app,'documents.list',{kind});await go(app,'choices',{kind})}
 await go(app,'documents.get',{kind:'quote',number:o.number},404);await go(app,'documents.list',{kind:'constructor'},400);await go(app,'nothing',{},404);await go(app,'constructor.list',{},404);await act(app,'close','quote',q.number,400);await create(app,'payment',{number:p.number},400);

 // Branches: everyone works in their own, and numbers run per branch
 const user=(username,more)=>({user:{username,name:'Test '+username,role:'Sales',permissions:roles.Sales,active:true,password:keys.next,...more}}),join=async(username,more)=>{await go(app,'users.save',user(username,more));const who=app.other();await go(who,'signin',{username,password:keys.next});return who};
 await go(app,'users.save',user('nobranch',{sites:[]}),400);await go(app,'users.save',user('nobranch',{sites:['ZZ']}),400);
 const seller=await join('seller',{sites:['T2']}),chief=await join('chief',{role:'Branch admin',permissions:roles['Branch admin'],sites:['T2','T3']}),keeper=await join('keeper',{role:'Warehouse',permissions:roles.Warehouse,sites:['T2']});
 assert.deepEqual((await go(seller,'boot',{})).sites.map(site=>site.code),['T2']);await deny(seller,'documents.get',{kind:'order',number:o.number});await deny(seller,'documents.list',{kind:'order',sites:['T1']});assert.equal((await go(seller,'documents.list',{kind:'order'})).total,0);
 await deny(seller,'create',{kind:'quote',site:'T1',...quote([line({discount:''})])});await go(app,'sites.save',{record:{code:'T1',name:'First',active:false}},400);await go(app,'sites.save',{record:{code:'T4',name:'Closed',active:false},isNew:true});await create(app,'quote',{site:'T4',...quote([line()])},400);

 // Items: category, brand and sub brand, a box of 12, expiry dates and minimum stock per branch
 await go(app,'brands.save',{record:{code:'B1',name:'Brand one',subBrands:['Gold','Gold'],active:true},isNew:true},400);await go(app,'brands.save',{record:{code:'B1',name:'Brand one',subBrands:['Gold','Silver'],active:true},isNew:true});await deny(seller,'brands.save',{record:{code:'B2',name:'x'},isNew:true});
 const milk={code:'MILK',name:'Milk',category:'FOOD',brand:'B1',subBrand:'Gold',unit:'PCS',price:'100',purchasePrice:'45',boxUnit:'CTN',boxSize:'12',boxPrice:'1100',stock:true,expiry:true,minimums:{T2:'30',T3:'5'},active:true};
 for(const wrong of [{category:'NONE'},{category:''},{brand:'NONE'},{subBrand:'Bronze'},{brand:''},{boxSize:'1'},{boxSize:'2.5'},{boxUnit:'PCS'},{boxPrice:'-1'},{minimums:{ZZ:'1'}},{minimums:{T2:'-1'}},{minimums:'x'}])await go(app,'products.save',{record:{...milk,...wrong},isNew:true},400);
 const kept=(await go(app,'products.save',{record:milk,isNew:true})).record;assert.equal(kept.boxSize,12);assert.deepEqual(kept.minimums,{T2:'30.0000',T3:'5.0000'});await go(app,'products.save',{record:{...milk,code:'SOAP',name:'Soap',category:'CARE',brand:'',subBrand:'',expiry:false,minimums:{},boxUnit:'',boxSize:''},isNew:true});

 // Conversion rates by start date: what was made keeps its rate
 const euro={code:'EUR',name:'Euro',active:true,rates:[{from:day(-30),rate:'2'},{from:day(-5),rate:'3'}]};
 for(const wrong of [{code:'USD'},{code:'ABC'},{rates:[]},{rates:[{from:day(),rate:'0'}]}])await go(app,'currencies.save',{record:{...euro,...wrong},isNew:true},400);
 await deny(seller,'currencies.save',{record:euro,isNew:true});await go(Accounts,'currencies.save',{record:euro,isNew:true});await create(seller,'quote',{currency:'GBP',...quote([line({product:'MILK',grossPrice:'100',discount:''})])},400);await create(app,'quote',{currency:'EUR',date:day(-31),...quote([line()])},400);
 const buy=await create(app,'porder',{site:'T2',party:'S1',currency:'EUR',date:day(-10),lines:[{product:'MILK',pack:'box',quantity:'4',grossPrice:'300'},{product:'MILK',quantity:'12',grossPrice:'40'}]});assert.equal(buy.rate,'2.0000');assert.equal(buy.number,'POT200000001');
 await go(Accounts,'currencies.save',{record:{...euro,rates:[{from:day(-30),rate:'9'},{from:day(-5),rate:'3'}]}});assert.equal((await get('porder',buy.number)).rate,'2.0000');
 const got=(lot,expiry,quantity=1,at=1)=>({order:buy.number,lines:[{line:at,quantity:String(quantity),lot,expiry}]});
 for(const wrong of [got('',day(20)),got('A',''),got('A','x'),got('A',day(20),'0.3333')])await create(app,'receipt',wrong,400);
 await create(keeper,'receipt',got('late',day(200),2));await create(app,'receipt',got('LATE',day(201)),400);const soon=await create(app,'receipt',got('SOON',day(20)));await create(app,'receipt',got('OLD',day(-1)));
 assert.equal(soon.lines[0].unitCost,'50.0000');assert.ok(!('unitCost' in (await go(keeper,'documents.get',{kind:'receipt',number:soon.number})).document.lines[0]));
 await create(app,'receipt',got('LATE',day(200),12,2)); // 48 units at 50 and 12 at 80 make 56 on average
 assert.equal((await go(app,'stock.list',{sites:['T2']})).stock.find(row=>row.code==='MILK').quantity,'60.0000');
 const old=await go(chief,'stock.expiry',{});assert.deepEqual(old.batches.map(row=>[row.lot,row.days,row.quantity,row.value]),[['OLD',-1,'12.0000','672.0000'],['SOON',20,'12.0000','672.0000']]);assert.equal((await go(app,'stock.expiry',{days:'365'})).batches.length,3);await go(app,'stock.expiry',{days:'x'},400);

 // Boxes and units, samples, and prices below the list
 const sell=lines=>({...quote(lines),category:'Normal'}),milks=(more={})=>({product:'MILK',quantity:'1',grossPrice:'100',...more});
 for(const wrong of [milks({grossPrice:'99.9999'}),milks({discount:'1'}),milks({pack:'box'}),milks({pack:'box',grossPrice:'1100',quantity:'0.3333'}),milks({pack:'crate'}),milks({sample:true,pack:'box'}),{product:'SOAP',quantity:'1',grossPrice:'100',pack:'box'}])await create(seller,'order',sell([wrong]),400);
 const deal=await create(seller,'order',sell([milks({pack:'box',grossPrice:'1100'}),milks({quantity:'5'}),milks({quantity:'3',sample:true,grossPrice:'70'})]));assert.equal(deal.number,'OT200000001');assert.equal(deal.total,'1600.0000');assert.equal(deal.lines[2].amount,'0.0000');assert.equal(deal.lines[0].unit,'CTN');
 const sent=await create(keeper,'delivery',{order:deal.number,lines:[{line:1,quantity:'1'},{line:2,quantity:'5'},{line:3,quantity:'3'}]});await go(keeper,'validate',{number:sent.number});
 const out=await get('delivery',sent.number);assert.deepEqual(out.lines.map(l=>l.lots.map(lot=>[lot.lot,lot.quantity])),[[['SOON','12.0000']],[['LATE','5.0000']],[['LATE','3.0000']]]);assert.equal(out.lines[0].unitCost,'56.0000');
 await create(app,'stockout',{site:'T2',description:'Expired',lines:[{product:'MILK',quantity:'13',lot:'OLD'}]},400);const all12=await create(app,'order',{site:'T2',...sell([milks({quantity:'29'})])}),too=await create(app,'delivery',{order:all12.number,lines:[{line:1,quantity:'29'}]});await go(app,'validate',{number:too.number},400);
 await create(app,'stockout',{site:'T2',description:'Expired',lines:[{product:'MILK',pack:'box',quantity:'1',lot:'old'}]});
 const some=await create(app,'return',{move:sent.number,lines:[{line:2,quantity:'2',reason:'Broken'}]});assert.deepEqual(some.lines[0].lots.map(lot=>[lot.lot,lot.quantity]),[['LATE','2.0000']]);await act(app,'delete','return',some.number);

 // An invoice, its discount, and who approves it
 const bill=await create(chief,'invoice',{move:sent.number});assert.equal(bill.total,'1600.0000');
 for(const wrong of [{percent:'0'},{percent:'101'},{reason:''}])await go(seller,'discount.ask',{number:bill.number,percent:'10',reason:'Good customer',...wrong},400);
 await deny(keeper,'discount.ask',{number:bill.number,percent:'10',reason:'x'});await go(seller,'discount.ask',{number:bill.number,percent:'10',reason:'Good customer'});await go(seller,'discount.ask',{number:bill.number,percent:'5',reason:'Again'},400);
 await act(app,'post','invoice',bill.number,400);await deny(seller,'discount.decide',{number:bill.number,approve:true});assert.equal((await go(chief,'alerts',{})).now.discounts,1);assert.equal((await go(app,'discounts.list',{})).documents.length,1);
 const less=(await go(chief,'discount.decide',{number:bill.number,approve:true,note:'Fine'})).document;assert.equal(less.total,'1440.0000');assert.equal(less.askedDiscount.state,'Approved');assert.equal((await get('order',deal.number)).reduced,'160.0000');await go(chief,'discount.decide',{number:bill.number,approve:true},400);await go(seller,'discount.ask',{number:bill.number,percent:'5',reason:'More'},400);
 const told=await go(seller,'alerts',{});assert.equal(told.events[0].type,'Discount approved');assert.ok(told.events.some(event=>event.kind==='invoice'&&event.type==='Created'));await go(seller,'alerts.seen',{id:told.events[0].id});assert.equal((await go(seller,'alerts',{})).unread,0);await go(seller,'alerts.seen',{id:'x'},400);
 await act(app,'delete','invoice',bill.number);assert.equal((await get('order',deal.number)).reduced,'0.0000');const second=await create(chief,'invoice',{move:sent.number});await go(chief,'discount.ask',{number:second.number,percent:'50',reason:'Own'});await deny(chief,'discount.decide',{number:second.number,approve:true});await go(app,'discount.decide',{number:second.number,approve:false});assert.equal((await get('invoice',second.number)).total,'1600.0000');
 await act(app,'post','invoice',second.number);

 // Another currency: the order fixes the rate, and the accounts and figures are in the company's own
 const abroad=await create(app,'order',{site:'T3',currency:'EUR',category:'Direct invoicing',party:'C1',lines:[{product:'P2',quantity:'2',grossPrice:'50'}]});assert.equal(abroad.rate,'3.0000');await go(app,'currencies.save',{record:{...euro,rates:[{from:day(-30),rate:'9'},{from:day(-5),rate:'7'}]}});
 const far=await create(app,'invoice',{order:abroad.number});assert.equal(far.rate,'3.0000');await act(app,'post','invoice',far.number);assert.equal((await go(app,'entries.list',{sites:['T3']})).entries.find(row=>row.debit).debit,'300.0000');
 const cash=await create(app,'payment',{order:abroad.number,amount:'100'});await act(app,'post','payment',cash.number);assert.equal((await go(app,'entries.list',{sites:['T3'],party:'C1'})).closing,'0.0000');

 // Reports
 const mine=await go(Accounts,'statement',{party:'c1',from:day(-1),to:day()});assert.equal(mine.lines.at(-1)?.balance??mine.opening,mine.closing);const every=(await go(Accounts,'statement',{party:'C1'})).lines;assert.ok(every.some(row=>row.kind==='invoice')&&every.every(row=>row.source?row.kind:!row.kind),'A line of a statement names the kind of its document');const north=await go(chief,'statement',{party:'C1',sites:['T2']});assert.equal(north.closing,'1600.0000');assert.equal(north.lines.length,1);await go(chief,'statement',{party:'NONE'},400);await deny(keeper,'statement',{party:'C1'});
 const daily=(await go(chief,'invoices.daily',{from:day(-1),to:day()})).days;assert.deepEqual(daily.map(row=>[row.site,row.count,row.net]),[['T2',1,'1600.0000'],['T3',1,'300.0000']]);
 const pace=(await go(app,'stock.speed',{from:day(-30),to:day()})).products;assert.equal(pace.find(row=>row.code==='MILK').state,'Fast');assert.equal(pace.find(row=>row.code==='MILK').sold,'20.0000');assert.equal(pace.find(row=>row.code==='SOAP').state,'Not in stock');
 const low=(await go(app,'stock.list',{})).stock.filter(row=>row.short);assert.deepEqual(low.map(row=>[row.site,row.short]),[['T2','2.0000'],['T3','5.0000']]);
 const gain=await go(chief,'sales.detail',{by:'region',from:day(-30),to:day()});assert.deepEqual(gain.rows.map(row=>[row.name,row.net,row.cost]),[['North','1900.0000','1132.0000']]);
 for(const by of ['site','group','category','brand','subBrand','item','customer','month','day','lines'])for(const filters of [{},{group:['Grocery']},{item:['MILK'],region:['North']}])await go(app,'sales.detail',{by,filters,from:day(-60),to:day()});
 const only=await go(app,'sales.detail',{by:'item',filters:{subBrand:['Gold']},from:day(-1),to:day()});assert.equal(only.rows.length,1);assert.equal(only.total.margin,'480.0000');await go(app,'sales.detail',{by:'everything'},400);await go(app,'sales.detail',{by:'item',filters:{x:[]}},400);await deny(seller,'sales.detail',{by:'item'});
 const board=await go(chief,'sales.table',{from:day(-60),to:day()});assert.equal(board.rows.reduce((sum,row)=>sum+Number(row[3]),0),1900);await go(app,'sales.table',{filters:{customer:['C2']}});await deny(Accounts,'sales.table',{});
 await deny(seller,'events.list',{});const seenAll=await go(chief,'events.list',{});assert.ok(seenAll.events.every(event=>event.site!=='T1'));await go(app,'events.list',{from:day(-1),to:day()});
 await go(app,'prefs.save',{key:'ceo',value:{side:true,designs:{Regions:'ring'}}});assert.deepEqual((await go(app,'boot',{})).prefs.ceo.designs,{Regions:'ring'});await go(app,'prefs.save',{key:'seen',value:1},400);await go(app,'prefs.save',{key:'ceo',value:'x'.repeat(5000)},400);
 await go(app,'choices',{kind:'order',sites:['T2']});await go(keeper,'choices',{kind:'receipt'});

 // Transfers: one document takes goods out of one branch and into another, with their batch, expiry date and cost
 const cream={...milk,code:'CREAM',name:'Cream',boxPrice:'1000',minimums:{}},nut={...milk,code:'NUT',name:'Nut',expiry:false,boxUnit:'',boxSize:'',boxPrice:'',brand:'',subBrand:'',minimums:{}},there=async(code,site)=>(await go(app,'stock.list',{sites:[site]})).stock.find(row=>row.code===code);
 await go(app,'products.save',{record:cream,isNew:true});await go(app,'products.save',{record:nut,isNew:true});const cow=await create(app,'porder',{site:'T2',party:'S1',lines:[{product:'CREAM',quantity:'40',grossPrice:'50'},{product:'NUT',quantity:'100',grossPrice:'10'}]});
 assert.equal((await there('NUT','T2')).coming,'100.0000');const cows=await create(app,'receipt',{order:cow.number,lines:[{line:1,quantity:'30',lot:'C1',expiry:day(30)},{line:2,quantity:'100'}]});assert.equal((await there('CREAM','T2')).coming,'10.0000');
 const shift=(more={})=>({kind:'transfer',site:'T2',to:'T3',lines:[{product:'CREAM',pack:'box',quantity:'1'},{product:'NUT',quantity:'10'}],...more});
 for(const wrong of [{to:'T2'},{to:'ZZ'},{to:'T4'},{to:''},{lines:[]},{lines:[{product:'CREAM',quantity:'31'}]},{lines:[{product:'P2',quantity:'1'}]},{lines:[{product:'NUT',quantity:'0'}]},{lines:[{product:'CREAM',quantity:'1',lot:'NONE'}]}])await create(app,'transfer',shift(wrong),400);
 await deny(seller,'create',shift());await deny(keeper,'create',shift({site:'T3',to:'T2'}));assert.ok((await go(keeper,'choices',{kind:'transfer'})).sites.some(site=>site.code==='T3'));const trip=await create(keeper,'transfer',shift());assert.equal(trip.number,'TRFT200000001');assert.equal(trip.to,'T3');
 assert.equal((await there('CREAM','T2')).quantity,'18.0000');assert.equal((await there('CREAM','T3')).quantity,'12.0000');const moves=(await go(app,'movements.list',{product:'CREAM',lot:'c1',sites:['T3']})).movements;assert.deepEqual([moves.length,moves[0].quantity,moves[0].lot,moves[0].expiry,moves[0].document],[1,'12.0000','C1',day(30),trip.number]);assert.equal(moves[0].kind,trip.kind);assert.equal((await go(app,'movements.list',{lot:'NONE'})).total,0);
 const north3=await join('north',{role:'Warehouse',permissions:roles.Warehouse,sites:['T3']}),other=await join('west',{role:'Warehouse',permissions:roles.Warehouse,sites:['T1']});assert.equal((await go(north3,'documents.list',{kind:'transfer'})).total,1);await go(north3,'documents.get',{kind:'transfer',number:trip.number});assert.equal((await go(other,'documents.list',{kind:'transfer'})).total,0);await deny(other,'documents.get',{kind:'transfer',number:trip.number});
 // 10 nuts at 10 and then 10 at 20 make 15 on average where they arrive
 const dear=await create(app,'porder',{site:'T1',party:'S1',lines:[{product:'NUT',quantity:'10',grossPrice:'20'}]});await create(app,'receipt',{order:dear.number,lines:[{line:1,quantity:'10'}]});await create(app,'transfer',shift({site:'T1',lines:[{product:'NUT',quantity:'10'}]}));

 // Stock counts: the counted goods stand still, and the differences go into the stock
 const tally={kind:'count',site:'T3',description:'Year end'};for(const wrong of [{product:'NONE'},{site:'T4'},{brand:'B1',product:'NUT'},{group:1}])await create(app,'count',{...tally,...wrong},400);await deny(seller,'create',tally);await deny(keeper,'create',tally);await go(app,'choices',{kind:'count'});await deny(seller,'choices',{kind:'count'});
 const sheet=await create(north3,'count',{site:'T3',category:'FOOD',description:'Food'}),names=sheet.lines.map(row=>[row.product,row.lot,row.stock,row.counted]);assert.equal(sheet.state,'Open');assert.deepEqual(names,[['CREAM','C1','12.0000',''],['NUT','','20.0000','']]);assert.ok(!('unitCost' in sheet.lines[0]));assert.equal((await get('count',sheet.number)).lines[1].unitCost,'15.0000');
 await create(app,'count',{site:'T3',product:'NUT'},400);await create(app,'stockout',{site:'T3',description:'x',lines:[{product:'NUT',quantity:'1'}]},400);await create(app,'transfer',shift({lines:[{product:'NUT',quantity:'1'}]}),400);await create(app,'stockout',{site:'T2',description:'x',lines:[{product:'NUT',quantity:'1'}]});
 const enter=(...counted)=>({kind:'count',number:sheet.number,lines:counted.map((value,at)=>({line:at+1,counted:value}))});for(const wrong of [enter('-1'),enter('x'),enter('1','2','3'),{...enter('1'),lines:[]}])await go(north3,'create',wrong,400);
 await go(north3,'create',enter('10'));await deny(north3,'validate',{kind:'count',number:sheet.number});await act(app,'validate','count',sheet.number,400);const full=(await go(north3,'create',enter('0','23.5'))).document;assert.deepEqual(full.lines.map(row=>row.variance),['-12.0000','3.5000']);
 const ended=(await act(chief,'validate','count',sheet.number)).document;assert.equal(ended.state,'Validated');assert.equal((await there('CREAM','T3')).quantity,'0.0000');assert.equal((await there('NUT','T3')).quantity,'23.5000');await act(app,'validate','count',sheet.number,400);await act(app,'release','count',sheet.number,400);await go(app,'create',enter('1'),400);
 const spare2=await create(app,'count',{site:'T3',empty:true});assert.ok(spare2.lines.some(row=>row.product==='SOAP'&&row.stock==='0.0000'));await act(app,'release','count',spare2.number);await create(app,'stockout',{site:'T3',description:'x',lines:[{product:'NUT',quantity:'3.5'}]});

 // Payment terms: the end of the month first, then the months, then the days
 const term=(code,more)=>({record:{code,name:'Terms '+code,active:true,...more},isNew:true});for(const wrong of [{days:'-1'},{days:'1.5'},{months:'121'},{days:'4000'}])await go(app,'terms.save',term('X',wrong),400);await deny(seller,'terms.save',term('X',{}));
 await go(Accounts,'terms.save',term('D30',{days:'30'}));await go(app,'terms.save',term('EOM',{months:'1',end:true}));await go(app,'terms.save',term('OFF',{active:false}));await go(seller,'terms.list',{});await deny(keeper,'terms.list',{});
 // Without an authorised credit the whole order is paid, and posted, before its goods leave; the cash customer inquiry says what is pending
 {await go(app,'customers.save',{record:{code:'CASH',name:'Pays first',active:true},isNew:true});const buy=quantity=>create(app,'order',{site:'T2',party:'CASH',category:'Normal',lines:[{product:'NUT',quantity,grossPrice:'100'}]}),seen=async(more={})=>{const got=await go(app,'cash.customer',{party:'cash',...more});return [got.customers.map(row=>[row.site,row.ar,row.orders,row.difference].map(value=>String(value).replace('.0000',''))),got.pending.map(row=>[row.kind,row.pending.replace('.0000',''),row.state])]};
  await create(app,'stockin',{site:'T2',description:'For cash',lines:[{product:'NUT',quantity:'5'}]});const first=await buy('3'),take={order:first.number,lines:[{line:1,quantity:'1'}]},pay=(amount,more={})=>create(app,'payment',{order:first.number,amount,...more});
  for(const who of [keeper,app])assert.match((await go(who,'create',{kind:'delivery',...take},400)).error,/not paid in full/);assert.deepEqual(await seen(),[[['T2','0','300','-300']],[['order','300','To be paid']]]);
  const one=await pay('100');await act(app,'post','payment',one.number);await create(keeper,'delivery',take,400);const two=await pay('200');await create(keeper,'delivery',take,400);assert.deepEqual(await seen(),[[['T2','-100','300','-200']],[['payment','200','Not posted']]]);
  await act(app,'post','payment',two.number);assert.deepEqual(await seen(),[[['T2','-300','300','0']],[]]);const gone=await create(keeper,'delivery',{order:first.number,lines:[{line:1,quantity:'3'}]});await go(keeper,'validate',{number:gone.number});assert.deepEqual(await seen(),[[['T2','-300','300','0']],[]]);
  const bill=await create(app,'invoice',{move:gone.number});assert.deepEqual((await seen())[0],[['T2','-300','300','0']]);await act(app,'post','invoice',bill.number);assert.deepEqual(await seen(),[[['T2','-300','300','0']],[]]);
  const back=await create(keeper,'return',{move:gone.number,lines:[{line:1,quantity:'1',reason:'Broken'}]});await deny(keeper,'create',{kind:'credit',back:back.number});const memo=await create(chief,'credit',{back:back.number});assert.deepEqual(await seen(),[[['T2','-300','200','100']],[['order','-100','To be refunded']]]);
  await act(chief,'post','credit',memo.number);assert.deepEqual((await seen())[0],[['T2','-300','200','100']]);const out=await pay('100',{refund:true});assert.deepEqual((await seen())[1],[['payment','-100','Not posted']]);await act(chief,'post','payment',out.number);assert.deepEqual(await seen(),[[['T2','-200','200','0']],[]]);
  {const {lines}=await go(app,'cash.customer',{party:'cash',lines:true});assert.deepEqual(lines.map(row=>[row.kind,row.amount.replace('.0000',''),row.state]).sort(),[['order','200','Paid'],['payment','-100','Received'],['payment','-200','Received'],['payment','100','Received']].sort());assert.ok(lines.every(row=>row.time>0&&row.by&&row.partyName==='Pays first'))}

  // A delivery made while the customer had a credit waits for the payment once it is taken away
  const limit=value=>go(app,'customers.save',{record:{code:'CASH',name:'Pays first',active:true,limit:value}});await limit('500');const later=await buy('1'),held=await create(keeper,'delivery',{order:later.number,lines:[{line:1,quantity:'1'}]});await limit('0');await go(keeper,'validate',{number:held.number},400);await limit('500');await go(keeper,'validate',{number:held.number});
  await deny(Cashier,'cash.customer',{});await deny(keeper,'cash.customer',{});assert.deepEqual((await go(app,'cash.customer',{party:'cash',sites:['T3']})).customers,[]);
  // The differences are what is pending
  const got=await go(app,'cash.customer',{}),sum=(rows,key)=>rows.reduce((all,row)=>all+Math.round(Number(row[key])*1e4),0);assert.equal(-sum(got.customers,'difference'),sum(got.pending,'pending'));}
 // Customer credit is changed only by those who may
 const shop={code:'K1',name:'Credit shop',phone:'',email:'',address:'',taxNumber:'',taxRule:'',active:true};await deny(seller,'customers.save',{record:{...shop,credit:'Controlled',limit:'100'},isNew:true});await go(seller,'customers.save',{record:shop,isNew:true});
 for(const wrong of [{credit:'Other'},{limit:'-1'},{limit:'x'},{terms:'NONE'},{terms:'OFF'}])await go(app,'customers.save',{record:{...shop,...wrong}},400);const held=(await go(app,'customers.save',{record:{...shop,credit:'Controlled',limit:'500',terms:'D30'}})).record;assert.equal(held.limit,'500.0000');
 await deny(seller,'customers.save',{record:{...shop,phone:'9099000001'}});assert.equal((await go(chief,'customers.save',{record:{...shop,phone:'9099000001'}})).record.credit,'Controlled');await deny(seller,'customers.save',{record:{...shop,limit:'900'}});
 const nuts=(quantity,more={})=>({site:'T2',party:'K1',category:'Normal',lines:[{product:'NUT',quantity,grossPrice:'100'}],...more}),said2=await go(seller,'create',{kind:'order',...nuts('6')});assert.match(said2.warning,/over the authorised credit/);const big=said2.document;assert.equal(big.terms,'D30');
 await deny(seller,'create',{kind:'order',number:big.number,...nuts('6',{terms:'EOM'})});await go(chief,'create',{kind:'order',number:big.number,...nuts('6')});await create(app,'order',{number:big.number,...nuts('6',{terms:'EOM'})});await go(chief,'create',{kind:'order',number:big.number,...nuts('6')});await create(app,'order',{number:big.number,...nuts('6',{terms:'D30'})});
 await create(keeper,'delivery',{order:big.number,lines:[{line:1,quantity:'6'}]},400);const part=await create(keeper,'delivery',{order:big.number,lines:[{line:1,quantity:'5'}]});assert.deepEqual(await go(seller,'credit',{party:'k1'}),{credit:'Controlled',limit:'500.0000',used:'500.0000',coming:'100.0000',left:'0.0000'});
 await go(app,'customers.save',{record:{...shop,limit:'499'}});await go(keeper,'validate',{number:part.number},400);const early=await create(app,'payment',{order:big.number,amount:'1'});await go(keeper,'validate',{number:part.number});assert.equal((await go(app,'credit',{party:'K1'})).left,'0.0000');await go(app,'credit',{party:'NONE'},400);await deny(Cashier,'credit',{party:'K1'});
 assert.equal((await there('NUT','T2')).ordered,'1.0000');await go(app,'customers.save',{record:{...shop,credit:'Blocked'}});await create(app,'order',nuts('1'),400);await create(app,'delivery',{order:big.number,lines:[{line:1,quantity:'1'}]},400);await go(app,'customers.save',{record:{...shop,credit:'Free',limit:'900000000'}});

 // Aged balances: by due date, and equal to the balances of the accounts
 const owe=await create(app,'invoice',{move:part.number});const [y,m,d0]=day().split('-').map(Number);assert.equal(owe.due,new Date(Date.UTC(y,m-1,d0+30)).toISOString().slice(0,10));assert.equal((await go(app,'aged',{})).parties.some(row=>row.party==='K1'),false);
 await act(app,'post','invoice',owe.number);await act(app,'post','payment',early.number);const age=async(more={})=>(await go(app,'aged',more)).parties.find(row=>row.party==='K1');assert.deepEqual([(await age()).later,(await age()).total],['499.0000','499.0000']);
 await go(Accounts,'journal',{description:'Opening balance',date:day(-45),lines:[{account:'A100',party:'K1',debit:'70'},{account:'A200',credit:'70'}]});assert.equal((await age()).d60,'70.0000');assert.equal((await go(app,'credit',{party:'K1'})).used,'569.0000');
 const month=await create(app,'order',nuts('1',{terms:'EOM'})),gone1=await create(app,'delivery',{order:month.number,lines:[{line:1,quantity:'1'}]});await go(app,'validate',{number:gone1.number});const later=await create(app,'invoice',{move:gone1.number});assert.equal(later.due,new Date(Date.UTC(y,m,new Date(Date.UTC(y,m,0)).getUTCDate())).toISOString().slice(0,10).replace(/^.*$/,date=>{const last=new Date(Date.UTC(y,m,0)).getUTCDate(),next=new Date(Date.UTC(y,m+1,0));return new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth(),Math.min(last,next.getUTCDate()))).toISOString().slice(0,10)}));
 await create(app,'payment',{order:month.number,amount:'100'}).then(made=>act(app,'post','payment',made.number));assert.equal((await age()).advance,'-100.0000');await act(app,'post','invoice',later.number);assert.equal((await age()).advance,'0.0000');assert.equal((await go(app,'aged',{date:day(-40)})).parties.find(row=>row.party==='K1').total,'70.0000');
 const debt=await create(app,'pinvoice',{move:cows.number});assert.equal(debt.due,day());await act(app,'post','pinvoice',debt.number);assert.equal((await go(app,'aged',{by:'supplier'})).items[0].open,'2500.0000');
 for(const [by,account] of [['customer','A100'],['supplier','A150']]){const got=await go(Accounts,'aged',{by}),sum=got.parties.reduce((all,row)=>all+Math.round(Number(row.total)*1e4),0),ledger=(await go(Accounts,'balances',{})).balances.find(row=>row.account===account);assert.equal(sum,Math.round(Number(ledger.closing)*1e4)*(by==='supplier'?-1:1)+0,`The aged balance of every ${by} is the balance of ${account}`)}
 await go(app,'aged',{date:'x'},400);await deny(Cashier,'aged',{});

 // Price lists: the customer's own before the general one, then the highest quantity reached
 const list=(code,more={})=>({record:{code,name:'List '+code,active:true,customer:'',from:day(-1),to:'',lines:[{product:'NUT',minimum:'',price:'90'},{product:'NUT',minimum:'10',price:'80'},{product:'CREAM',pack:'box',price:'900'}],...more},isNew:true});
 for(const wrong of [{from:''},{to:day(-2)},{customer:'NONE'},{lines:[]},{lines:[{product:'NONE',price:'1'}]},{lines:[{product:'NUT',price:'-1'}]},{lines:[{product:'NUT',pack:'box',price:'1'}]},{lines:[{product:'NUT',price:'1'},{product:'NUT',minimum:'0',price:'2'}]}])await go(app,'prices.save',list('X',wrong),400);
 await deny(seller,'prices.save',list('X'));await go(app,'prices.save',list('ALL'));await go(app,'prices.save',list('OLD',{to:day(-1),lines:[{product:'NUT',price:'1'}]}));await go(app,'prices.save',list('MINE',{customer:'K1',lines:[{product:'NUT',minimum:'5',price:'70'}]}));await go(seller,'prices.list',{});
 const at=async(quantity,price,party='K1',status=200,more={})=>create(seller,'order',{party,category:'Normal',lines:[{product:'NUT',quantity,grossPrice:price,...more}]},status);
 await at('5','70');await at('5','69.9999','K1',400);await at('4','90');await at('4','89','K1',400);await at('10','80','C1');await at('10','79','C1',400);await at('9','90','C1');await at('9','80','C1',400);await create(seller,'order',{party:'C1',category:'Normal',lines:[{product:'CREAM',pack:'box',quantity:'1',grossPrice:'900'},{product:'CREAM',quantity:'1',grossPrice:'100'}]});
 assert.equal((await go(seller,'choices',{kind:'order'})).prices.length,3);

 // Every document of an order, of the branches and kinds one may see, and what is still to pay on an invoice
 const whole=await go(app,'documents.get',{kind:'invoice',number:later.number});assert.deepEqual(whole.related.map(one=>one.kind),['order','delivery','invoice','payment']);assert.deepEqual(whole.standing,{credited:'0.0000',paid:'100.0000',open:'0.0000'});assert.equal(whole.party.name,'Credit shop');assert.equal(whole.terms,'Terms EOM');
 assert.deepEqual((await go(keeper,'documents.get',{kind:'delivery',number:gone1.number})).related.map(one=>one.kind),['order','delivery'].filter(kind=>roles.Warehouse.includes({order:'orders.view',delivery:'deliveries.view'}[kind])));assert.deepEqual((await go(app,'documents.get',{kind:'transfer',number:trip.number})).related,[]);
 const half=await go(app,'documents.get',{kind:'invoice',number:owe.number});assert.deepEqual([half.standing.paid,half.standing.open],['1.0000','499.0000']);for(const [kind,number] of [['porder',cow.number],['receipt',cows.number],['pinvoice',debt.number]])assert.ok((await go(app,'documents.get',{kind,number})).related.length>=3);

 // The type of each account, for profit and loss and the balance sheet
 const chart=(await go(Accounts,'accounts.list',{})).accounts;assert.deepEqual(chart.filter(row=>row.code.startsWith('A')).map(row=>row.type),['Asset','Liability','Income','Expense','Asset','Liability','Asset']);await go(Accounts,'accounts.save',{record:{code:'R1',name:'Rent',type:'Other',active:true},isNew:true},400);await go(Accounts,'accounts.save',{record:{code:'R1',name:'Rent',type:'Expense',active:true},isNew:true});
 assert.ok((await go(Accounts,'balances',{})).balances.every(row=>row.type));

 // Periods are closed in order, once everything in them is posted, and nothing is dated in a closed one
 const months=(await go(Accounts,'periods.list',{})).periods,first=months.at(-1),next=months.at(-2);assert.ok(months.length>=2);assert.equal(months[0].ended,months[0].to<day());await deny(chief,'periods.close',{to:first.to});await deny(seller,'periods.list',{});await go(Accounts,'periods.close',{to:next.to},400);await go(Accounts,'periods.close',{to:months[0].to},400);await go(Accounts,'periods.open',{to:first.to},400);
 for(const row of [...months].reverse().filter(row=>row.ended&&row.to<day(-44))){assert.equal(row.waiting,0);await go(Accounts,'periods.close',{to:row.to})}const shut=(await go(Accounts,'periods.list',{})).periods.filter(row=>row.closed);
 if(shut.length){const last=shut[0].to;for(const [kind,rest] of [['stockin',goods('1')],['payment',{order:month.number,amount:'1'}],['transfer',shift({lines:[{product:'NUT',quantity:'1'}]})]])await create(app,kind,{...rest,date:last},400);await go(Accounts,'journal',{...journal(pair),date:last},400);await create(app,'quote',{date:last,...quote([line()])});await go(Accounts,'periods.open',{to:last});await go(Accounts,'journal',{...journal(pair),date:last});await go(Accounts,'periods.close',{to:last})}

 // Passwords and access that is taken away
 await go(app,'users.save',{user:{...all[0],role:'Sales',permissions:[]}},400);await go(app,'users.save',{user:{...all[0],active:false}},400);
 await go(Sales,'password.change',{current:'wrong password',password:keys.next},400);await go(Sales,'password.change',{current:keys.Sales,password:keys.next});await go(app.other(),'signin',{username:'sales',password:keys.Sales},401);await go(app.other(),'signin',{username:'sales',password:keys.next});
 await go(app,'users.save',{user:{...all.find(user=>user.username==='cashier'),active:false}});await go(Cashier,'boot',{});await go(Cashier,'documents.list',{kind:'order'},401);await go(app.other(),'signin',{username:'cashier',password:keys.Cashier},401);
 for(let n=0;n<5;n++)await go(app.other(),'signin',{username:'accounts',password:'wrong password'},401);await go(app.other(),'signin',{username:'accounts',password:keys.Accounts},429);
 const still=app.other(app.cookie);await go(app,'signout',{});await go(still,'users.list',{},401);

 // Remember me: the cookie outlives the browser, and otherwise it does not
 for(const [remember,wanted] of [[true,/; Max-Age=2592000$/],[false,/SameSite=Strict$/],['yes',/SameSite=Strict$/]]){const {status,set}=await app.other().send('signin',{username:'admin',password:keys.admin,remember});assert.equal(status,200);assert.match(set.split(', ').find(one=>one.startsWith('tote_session=')),wanted);checks++}

 // Requests from elsewhere
 for(const headers of [{Origin:'http://example.com'},{'Content-Type':'text/plain'}]){assert.equal((await app.send('boot',{},headers)).status,403);checks++}
 assert.equal((await app.send('','not json')).status,400);assert.equal((await app.send('',JSON.stringify('x'.repeat(1100000)))).status,413);checks+=2;
 let log='';try{log=readFileSync(app.path+'-wal').toString('latin1')}catch(problem){if(problem.code!=='ENOENT')throw problem} // Read first: what leaves it goes into the file itself
 const file=log+readFileSync(app.path).toString('latin1');for(const key of Object.values(keys))assert.ok(!file.includes(key),'No password is stored as typed');
 return said;
}

try{
 const keys=Object.fromEntries(['admin','Sales','Cashier','Accounts','Warehouse','Purchasing','next'].map(key=>[key,secret()]));
 const react=await start('react',3491,'react'),python=await start('python',3492,'python');
 const [one,two]=[await flow(react,keys),await flow(python,keys)];
 assert.equal(one.length,two.length);one.forEach((answer,at)=>assert.deepEqual(two[at],answer,`Both versions give the same answer to ${answer[0]}`));

 // Both versions on one database: one signs in, the other knows it, and numbers carry on
 const a=await start('react',3493,'shared'),b=await start('python',3494,'shared');
 assert.equal((await a.send('setup',{company:company(),categories:[{code:'FOOD',name:'Food',group:'Grocery'}],administrator:{name:'Test Admin',username:'admin',password:keys.admin}})).status,200);
 b.cookie=a.cookie;assert.equal((await b.send('boot')).body.state,'ready');
 await b.send('customers.save',{record:{code:'C1',name:'Test',active:true},isNew:true});await a.send('products.save',{record:{code:'P1',name:'Test',category:'FOOD',unit:'UN',price:'1',stock:true,active:true},isNew:true});
 const quote={kind:'quote',party:'C1',lines:[{product:'P1',quantity:'1',grossPrice:'1'}]},made=await Promise.all(Array.from({length:20},(_,n)=>(n%2?a:b).send('create',quote)));
 assert.deepEqual(made.map(r=>r.body.document.number).sort(),Array.from({length:20},(_,n)=>`QT1${String(n+1).padStart(8,'0')}`));
 assert.equal((await b.other().send('signin',{username:'admin',password:keys.admin})).status,200);
 const order=(await b.send('create',{kind:'order',category:'Normal',first:made[0].body.document.number})).body.document;assert.equal((await a.send('documents.get',{kind:'order',number:order.number})).body.document.total,'1.0000');
 // Ten people take the last goods at once: the stock never goes below nothing
 await a.send('create',{kind:'stockin',description:'Test',lines:[{product:'P1',quantity:'4'}]});const taken=await Promise.all(Array.from({length:10},(_,n)=>(n%2?a:b).send('create',{kind:'stockout',description:'Test',lines:[{product:'P1',quantity:'1'}]})));
 assert.equal(taken.filter(r=>r.status===200).length,4);assert.equal((await b.send('stock.list')).body.stock[0].quantity,'0.0000');
 const db=new DatabaseSync(a.path,{readOnly:true});assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');db.close();
 console.log(`PASS: ${checks} requests answered as expected, the same in both versions, and one database shared by both`);
}finally{stop()}
