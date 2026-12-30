// The whole flow in both versions: company, people, permissions, taxes, stock, sales, purchasing and accounting.
//   npm run build && npm test
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';

const roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles;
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
 for(const role of ['Sales','Cashier','Accounts','Warehouse','Purchasing']){await go(app,'users.save',{user:{username:role,name:'Test '+role,role,permissions:role==='Sales'?[...roles.Sales,'discounts.validate']:roles[role],active:true,password:keys[role]}});people[role]=app.other();await go(people[role],'signin',{username:role.toUpperCase(),password:keys[role]})}
 const {Sales,Cashier,Accounts,Warehouse}=people;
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
 await go(Sales,'customers.save',{record:{...customer,code:'none'},isNew:false},404);await deny(Sales,'products.save',{record:product,isNew:true});await go(Sales,'customers.save',{record:{...customer,code:'C2',taxRule:'LOCAL'},isNew:true});await go(Sales,'customers.save',{record:{...customer,code:'C3',taxRule:'EXPORT'},isNew:true});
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
 q=await create(Sales,'quote',{number:q.number,valid:day(9),reference:'Changed',...quote([line(),line({product:'P2',quantity:'1.33335',grossPrice:'0.33335',discount:''})])});
 assert.equal(q.lines[0].netPrice,'9.4500');assert.equal(q.lines[0].amount,'28.3500');assert.equal(q.lines[1].quantity,'1.3334');assert.equal(q.lines[1].grossPrice,'0.3334');assert.equal(q.lines[1].amount,'0.4446');assert.equal(q.total,'28.7946');assert.equal(q.tax,'0.0000');
 const spare=await create(Sales,'quote',quote([line()]));await deny(Sales,'delete',{kind:'quote',number:spare.number});await act(app,'delete','quote',spare.number);await act(app,'delete','quote',spare.number,404);

 // Order, delivery and return
 await go(app,'company.save',{company:company({currency:'EUR'})},400);
 await create(Sales,'order',{first:'NONE',category:'Normal'},404);await deny(Warehouse,'create',{kind:'order',first:q.number});await create(Sales,'order',{first:q.number},400);await create(Sales,'order',{first:q.number,category:'Direct invoicing'},400);
 const o=await create(Sales,'order',{first:q.number,category:'Normal'});assert.equal(o.total,q.total);await create(Sales,'order',{first:q.number,category:'Normal'},400);await create(Sales,'quote',{number:q.number,...quote([line()])},400);await act(app,'delete','quote',q.number,400);
 const waiting=await go(Warehouse,'choices',{kind:'delivery'});assert.ok(!/price|total|amount|28\.7946/i.test(JSON.stringify(waiting)),'The warehouse sees no prices');
 for(const [action,rest] of [['documents.list',{kind:'order'}],['documents.get',{kind:'order',number:o.number}],['create',{kind:'payment',order:o.number,amount:'1'}],['create',{kind:'invoice',order:o.number}],['create',{kind:'return',move:'x',lines:[]}],['choices',{kind:'return'}],['choices',{kind:'payment'}],['entries.list',{}],['balances',{}]])await deny(Warehouse,action,rest);
 for(const wrong of [[],[{line:0,quantity:'1'}],[{line:3,quantity:'1'}],[{line:true,quantity:'1'}],[{line:1,quantity:'3.1'}],[{line:1,quantity:'0'}],[{line:1,quantity:'1'},{line:1,quantity:'1'}]])await create(Warehouse,'delivery',{order:o.number,lines:wrong},400);
 const gone=await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'3'}]});await create(Sales,'order',{number:o.number,category:'Normal',...quote([line()])},400);await act(app,'delete','order',o.number,400);await act(app,'delete','delivery',gone.number);
 const d=await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'2'},{line:2,quantity:'1.3334'}]});assert.ok(!('amount' in d.lines[0]));await create(Warehouse,'delivery',{order:o.number,lines:[{line:1,quantity:'1.5'}]},400);
 await deny(Cashier,'create',{kind:'delivery',order:o.number,lines:[{line:1,quantity:'1'}]});await create(app,'invoice',{move:d.number},400);await create(app,'return',{move:d.number,lines:[{line:1,quantity:'1',reason:'x'}]},400);
 assert.equal(await stock('P1'),'3.5000');await deny(Sales,'validate',{number:d.number});await go(Warehouse,'validate',{number:d.number});await go(Warehouse,'validate',{number:d.number},400);assert.equal(await stock('P1'),'1.5000');await act(app,'delete','delivery',d.number,400);
 const back={move:d.number,lines:[{line:1,quantity:'0.5',reason:'Broken'}]};for(const who of Object.values(people))await deny(who,'create',{kind:'return',...back});
 // The administrator lets the warehouse take returns, and it works at once
 const all=(await go(app,'users.list',{})).users,warehouse=all.find(user=>user.username==='warehouse');
 const changed=(await go(app,'users.save',{user:{...warehouse,permissions:['returns.create','deliveries.create']}})).user;assert.deepEqual(changed.permissions,['deliveries.view','deliveries.create','returns.view','returns.create']);
 await create(Warehouse,'return',{move:d.number,lines:[{line:1,quantity:'0.5',reason:''}]},400);const back1=await create(Warehouse,'return',back);assert.equal(back1.order,o.number);assert.equal(back1.deducted,true);assert.equal(await stock('P1'),'2.0000');
 await create(Warehouse,'return',{move:d.number,lines:[{line:1,quantity:'1.5001',reason:'x'}]},400);await go(Warehouse,'choices',{kind:'return'});assert.equal((await get('order',o.number)).reduced,'4.7250');
 const again=await create(app,'return',{...back,updateOrder:true});assert.equal((await get('order',o.number)).lines[0].delivered,'1.5000');await act(app,'delete','return',again.number);assert.equal((await get('order',o.number)).lines[0].delivered,'2.0000');assert.equal(await stock('P1'),'2.0000');
 await deny(Warehouse,'products.list',{});

 // The invoice takes the return off; what comes back later needs a credit memo
 await create(app,'invoice',{order:o.number},400);const i=await create(Accounts,'invoice',{move:d.number});assert.equal(i.total,'14.6196');await create(Accounts,'invoice',{move:d.number},400);await go(Accounts,'choices',{kind:'invoice'});
 await create(app,'credit',{back:back1.number},400);const late=await create(app,'return',{move:d.number,lines:[{line:1,quantity:'0.5',reason:'Late'}]});assert.equal(late.deducted,false);await create(app,'return',{...back,updateOrder:true},400);await act(app,'delete','invoice',i.number,400);await go(Accounts,'choices',{kind:'credit'});
 const c=await create(Accounts,'credit',{back:late.number});assert.equal(c.total,'4.7250');await create(Accounts,'credit',{back:late.number},400);await act(app,'delete','return',late.number,400);await create(Accounts,'credit',{bill:i.number,lines:[{line:1,quantity:'1.1'}]},400);
 const c2=await create(Accounts,'credit',{bill:i.number,lines:[{line:1,quantity:'1'}]});await act(app,'delete','credit',c2.number);assert.equal((await get('invoice',i.number)).lines[0].credited,'0.5000');

 // Posting needs the accounts, and a posted document stays
 await act(Accounts,'post','invoice',i.number,400);await go(app,'company.save',{company:company(accounts)});assert.equal((await go(Accounts,'accounts.list',{})).accounts.length,7);await deny(Cashier,'post',{kind:'invoice',number:i.number});
 await act(Accounts,'post','invoice',i.number);await act(Accounts,'post','invoice',i.number,400);await act(app,'delete','invoice',i.number,400);await act(Accounts,'post','credit',c.number);await act(app,'post','quote',q.number,400);
 // 28.7946 less the two returns of 4.7250 leaves 19.3446 to pay
 for(const amount of ['0','-1','19.3447','x'])await create(Cashier,'payment',{order:o.number,amount},400);await deny(Sales,'create',{kind:'payment',order:o.number,amount:'1'});await deny(Accounts,'create',{kind:'payment',order:o.number,amount:'1'});
 const p=await create(Cashier,'payment',{order:o.number,amount:'10',reference:'Slip 1'});assert.equal(p.posted,false);await deny(Cashier,'post',{kind:'payment',number:p.number});assert.equal((await act(Accounts,'post','payment',p.number)).document.entry,'ET100000001');await go(Cashier,'choices',{kind:'payment'});await create(Cashier,'payment',{order:o.number,amount:'9.3446'});await create(Cashier,'payment',{order:o.number,amount:'0.0001'},400);
 await create(Cashier,'payment',{order:o.number,amount:'1',refund:true},400);await deny(Cashier,'close',{kind:'order',number:o.number});await act(Sales,'close','order',o.number);await act(Sales,'close','order',o.number,400);await create(app,'delivery',{order:o.number,lines:[{line:1,quantity:'1'}]},400);
 assert.equal((await go(Cashier,'choices',{kind:'payment'})).from[0].refund,true);await create(Cashier,'payment',{order:o.number,amount:'9.4501',refund:true},400);const refund=await create(Cashier,'payment',{order:o.number,amount:'9.45',refund:true});await act(Accounts,'post','payment',refund.number);

 // An order without a quote, with tax, and one that is invoiced at once
 const taxed=await create(Sales,'order',{category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')});assert.equal(taxed.net,'200.0000');assert.equal(taxed.tax,'22.0000');assert.equal(taxed.total,'222.0000');assert.equal(taxed.lines[0].tax,'T1');
 assert.equal((await create(Sales,'order',{number:taxed.number,date:day(-11),category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')})).tax,'10.0000');await create(Sales,'order',{number:taxed.number,category:'Normal',...quote([line({product:'TAXED',quantity:'2',grossPrice:'100',discount:''})],'C2')});
 const d2=await create(app,'delivery',{order:taxed.number,lines:[{line:1,quantity:'2'}]});await go(app,'validate',{number:d2.number});assert.equal(await stock('TAXED'),'-2.0000');const i2=await create(Accounts,'invoice',{move:d2.number});await act(Accounts,'post','invoice',i2.number);
 const direct=await create(Sales,'order',{category:'Direct invoicing',...quote([line({product:'P2'})])});await create(app,'delivery',{order:direct.number,lines:[{line:1,quantity:'1'}]},400);await act(Sales,'close','order',direct.number,400);const i3=await create(Accounts,'invoice',{order:direct.number});await act(app,'delete','invoice',i3.number);await act(app,'delete','order',direct.number);

 // Purchasing: request, order, receipt, return, invoice, credit memo and payment
 const pr=await create(Purchasing,'request',{lines:[{product:'P1',quantity:'10'}]});await create(Purchasing,'request',{number:pr.number,lines:[{product:'TAXED',quantity:'10'}]});await go(Purchasing,'choices',{kind:'porder'});
 const po=await create(Purchasing,'porder',{first:pr.number,party:'S1',lines:[{product:'TAXED',quantity:'10',grossPrice:'6'}]});assert.equal(po.total,'66.6000');await create(Purchasing,'request',{number:pr.number,lines:[{product:'P1',quantity:'1'}]},400);await deny(Purchasing,'create',{kind:'receipt',order:po.number,lines:[{line:1,quantity:'1'}]});
 const bad=await create(app,'receipt',{order:po.number,lines:[{line:1,quantity:'1'}]});await act(app,'delete','receipt',bad.number);const re=await create(app,'receipt',{order:po.number,lines:[{line:1,quantity:'8'}]});assert.equal(await stock('TAXED'),'6.0000');
 await create(app,'preturn',{move:re.number,lines:[{line:1,quantity:'1',reason:'Broken'}]});const pi=await create(Accounts,'pinvoice',{move:re.number,reference:'Their 1'});assert.equal(pi.net,'42.0000');assert.equal(pi.tax,'4.6200');await act(Accounts,'post','pinvoice',pi.number);
 const pb=await create(app,'preturn',{move:re.number,lines:[{line:1,quantity:'2',reason:'Late'}]}),pc=await create(Accounts,'pcredit',{back:pb.number});assert.equal(pc.total,'13.3200');await act(Accounts,'post','pcredit',pc.number);assert.equal(await stock('TAXED'),'3.0000');
 const pp=await create(Accounts,'ppayment',{order:po.number,amount:'33.3'});await act(Accounts,'post','ppayment',pp.number);await act(Purchasing,'close','porder',po.number);assert.equal((await get('porder',po.number)).reduced,'33.3000');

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
 const mine=await go(Accounts,'statement',{party:'c1',from:day(-1),to:day()});assert.equal(mine.lines.at(-1)?.balance??mine.opening,mine.closing);const north=await go(chief,'statement',{party:'C1',sites:['T2']});assert.equal(north.closing,'1600.0000');assert.equal(north.lines.length,1);await go(chief,'statement',{party:'NONE'},400);await deny(keeper,'statement',{party:'C1'});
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

 // Passwords and access that is taken away
 await go(app,'users.save',{user:{...all[0],role:'Sales',permissions:[]}},400);await go(app,'users.save',{user:{...all[0],active:false}},400);
 await go(Sales,'password.change',{current:'wrong password',password:keys.next},400);await go(Sales,'password.change',{current:keys.Sales,password:keys.next});await go(app.other(),'signin',{username:'sales',password:keys.Sales},401);await go(app.other(),'signin',{username:'sales',password:keys.next});
 await go(app,'users.save',{user:{...all.find(user=>user.username==='cashier'),active:false}});await go(Cashier,'boot',{});await go(Cashier,'documents.list',{kind:'order'},401);await go(app.other(),'signin',{username:'cashier',password:keys.Cashier},401);
 for(let n=0;n<5;n++)await go(app.other(),'signin',{username:'accounts',password:'wrong password'},401);await go(app.other(),'signin',{username:'accounts',password:keys.Accounts},429);
 const still=app.other(app.cookie);await go(app,'signout',{});await go(still,'users.list',{},401);

 // Remember me: the cookie outlives the browser, and otherwise it does not
 for(const [remember,wanted] of [[true,/; Max-Age=2592000$/],[false,/SameSite=Strict$/],['yes',/SameSite=Strict$/]]){const {status,set}=await app.other().send('signin',{username:'admin',password:keys.admin,remember});assert.equal(status,200);assert.match(set,wanted);checks++}

 // Requests from elsewhere
 for(const headers of [{Origin:'http://example.com'},{'Content-Type':'text/plain'}]){assert.equal((await app.send('boot',{},headers)).status,403);checks++}
 assert.equal((await app.send('','not json')).status,400);assert.equal((await app.send('',JSON.stringify('x'.repeat(1100000)))).status,413);checks+=2;
 const file=readFileSync(app.path).toString('latin1')+(statSync(app.path+'-wal',{throwIfNoEntry:false})?readFileSync(app.path+'-wal').toString('latin1'):'');for(const key of Object.values(keys))assert.ok(!file.includes(key),'No password is stored as typed');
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
