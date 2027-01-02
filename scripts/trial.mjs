// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// A trial company with invented sample data, in a database of its own. The real company is never touched.
//   npm run build && npm run trial       then open http://127.0.0.1:3402
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {SPOTS} from './spots.mjs';

const json=name=>JSON.parse(readFileSync(new URL(`../lib/${name}.json`,import.meta.url),'utf8')),access=json('permissions'),flow=json('kinds'),profile=json('profile');
const folder=process.env.TOTE_TRIAL||join(homedir(),'Library/Application Support/tote-trial'),path=join(folder,'tote.sqlite'),making=join(folder,'making.sqlite'),PORT=Number(process.env.PORT||3402),root=new URL('..',import.meta.url).pathname;
mkdirSync(folder,{recursive:true,mode:0o700});
async function serve(database,quiet){
 if(await fetch(`http://127.0.0.1:${PORT}/`).then(()=>true,()=>false))throw new Error(`Port ${PORT} is in use. Is the trial already open?`);
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(PORT)],{cwd:root,env:{...process.env,TOTE_DB:database,TOTE_COOKIE:'tote_trial'},stdio:quiet?['ignore','ignore','inherit']:'inherit'});
 process.once('exit',()=>child.kill());for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>process.exit());
 for(let i=0;i<150;i++){if(await fetch(`http://127.0.0.1:${PORT}/`).then(r=>r.ok,()=>false))return child;await new Promise(done=>setTimeout(done,100))}
 throw new Error('It did not start. Run npm run build first.');
}
class Person{
 cookie='';
 async do(action,rest={}){
  const origin=`http://127.0.0.1:${PORT}`,got=await fetch(origin+'/api',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:this.cookie},body:JSON.stringify({...rest,action})}),set=got.headers.get('set-cookie'),body=await got.json();
  if(set)this.cookie=set.split(';')[0];if(!got.ok)throw new Error(`${action}: ${body.error}`);return body;
 }
}
let seed=7;const chance=()=>(seed=seed*48271%2147483647)/2147483647,between=(low,high)=>low+Math.floor(chance()*(high-low+1)); // The same numbers every time
const ago=days=>{const date=new Date();date.setDate(date.getDate()-days);return date.toLocaleDateString('sv-SE')};
const expires=(days,months)=>{const date=new Date(ago(days)+'T12:00:00');date.setMonth(date.getMonth()+months);return date.toLocaleDateString('sv-SE')};

// code, name, category, brand, sub brand, price, cost, units per box, months it keeps, minimum, how well it sells
const GOODS=[['RICE-5','Long rice 5 kg','RICE',0,0,9500,7600,4,18,200,3],['RICE-25','Long rice 25 kg','RICE',0,1,43000,36500,1,18,60,2],['OATS-500','Oats 500 g','RICE',0,1,2400,1750,12,9,150,1],['OIL-1','Palm oil 1 L','OIL',1,0,2900,2250,12,12,250,3],['OIL-5','Palm oil 5 L','OIL',1,0,13500,10900,4,12,80,2],
 ['JUICE-1','Orange juice 1 L','DRINK',2,0,1800,1290,12,7,300,3],['COLA-50','Cola 50 cl','DRINK',2,0,600,410,24,8,500,4],['MILK-K','Kids milk 200 ml','DRINK',2,1,450,330,24,6,400,2],['CREAM-D','Day cream 50 ml','SKIN',3,0,5200,3100,12,24,60,2],['CREAM-N','Night cream 50 ml','SKIN',3,1,6100,3600,12,24,50,1],
 ['SOAP-3','Soap 3 pack','SKIN',3,0,1500,920,24,30,200,3],['SHAMP-4','Shampoo 400 ml','HAIR',4,0,3300,2050,12,30,120,2],['COND-4','Conditioner 400 ml','HAIR',4,0,3400,2150,12,30,100,1],['COMB-1','Comb set','HAIR',4,0,900,480,24,0,40,0]]
 .map(([code,name,category,brand,sub,price,cost,box,keeps,least,speed])=>({code,name,category,brand,sub,price,cost,box,keeps,least,speed,care:['SKIN','HAIR'].includes(category)}));
const BRANDS=[['SUNFIELD','Sunfield','Sunfield Gold','Sunfield Family'],['PALMORA','Palmora','Palmora Pure'],['ZESTI','Zesti','Zesti Light','Zesti Kids'],['LUMI','Lumi','Lumi Day','Lumi Night'],['CROWNLY','Crownly','Crownly Care']];
const CATEGORIES=[['RICE','Rice and grains','Grocery'],['OIL','Cooking oil','Grocery'],['DRINK','Drinks','Grocery'],['SKIN','Skin care','Non-Grocery'],['HAIR','Hair care','Non-Grocery']],MONTHS=14;

/** Payment terms, customer credit, price lists, a transfer, two stock counts and closed periods. */
async function more(admin){
 const save=(table,record,isNew=true)=>admin.do(table+'.save',{record:{active:true,...record},isNew}),make=async(kind,rest)=>(await admin.do('create',{kind,...rest})).document;
 for(const [code,name,days,months,end] of [['DAYS7','7 days','7','0',false],['DAYS30','30 days','30','0',false],['EOM1','End of the next month','0','1',true]])await save('terms',{code,name,days,months,end});
 for(const customer of (await admin.do('customers.list')).customers){const kind=customer.code.slice(-1);await save('customers',{...customer,...(kind==='4'?{terms:'DAYS30',credit:'Controlled',limit:'5000000'}:kind==='3'?{terms:'DAYS7',credit:'Controlled',limit:'300000'}:{terms:kind==='1'?'EOM1':''})},false)}
 for(const supplier of (await admin.do('suppliers.list')).suppliers)await save('suppliers',{...supplier,terms:'DAYS30'},false);
 await save('prices',{code:'QUANTITY',name:'Prices by quantity',customer:'',from:ago(0),to:'',lines:[{product:'RICE-5',pack:'unit',minimum:'50',price:'9200'},{product:'RICE-5',pack:'unit',minimum:'200',price:'8950'},{product:'COLA-50',pack:'box',minimum:'10',price:'13800'}]});
 await save('prices',{code:'WHOLESALE-LAG',name:'Sample Wholesale Lagos',customer:'C-LAG4',from:ago(0),to:'',lines:[{product:'OIL-1',pack:'unit',minimum:'',price:'2700'},{product:'SOAP-3',pack:'unit',minimum:'',price:'1400'}]});
 await make('transfer',{site:'LAG',to:'ABJ',description:'More soap for Abuja',lines:[{product:'SOAP-3',pack:'box',quantity:'1'},{product:'COLA-50',pack:'unit',quantity:'20'}]});
 const done=await make('count',{site:'ABJ',category:'SKIN',description:'Skin care, monthly count'});await admin.do('create',{kind:'count',number:done.number,lines:done.lines.map((line,at)=>({line:at+1,counted:String(Math.max(0,Number(line.stock)-(at?0:2)))}))});await admin.do('validate',{kind:'count',number:done.number});
 await make('count',{site:'PHC',category:'HAIR',description:'Hair care, still being counted'});
 for(const period of (await admin.do('periods.list')).periods.reverse())if(period.to<ago(75)&&!period.waiting)await admin.do('periods.close',{to:period.to});
}
async function fill(){
 const admin=new Person(),secrets={},secret=name=>secrets[name]=randomBytes(6).toString('hex'),save=(table,record)=>admin.do(table+'.save',{record:{active:true,...record},isNew:true}),sites=profile.sites.map(one=>one.code);
 const prefixes=Object.fromEntries([...Object.entries(flow.kinds).map(([key,kind])=>[key,kind.example]),['entry','ENT']]);
 await admin.do('setup',{company:{...profile.company,headOffice:'',name:'Tote Trial Company',legalName:'Tote Trial Company (sample data)',logo:'',address:'1 Sample Street, Lagos',phone:'',email:'',registrationNumber:'',taxNumber:'',prefixes,customerAccount:'1200',supplierAccount:'2100',salesAccount:'4000',purchaseAccount:'5000',bankAccount:'1000',cashAccount:'1010',taxCollected:'2200',taxDeductible:'1300'},
  administrator:{name:'Trial Administrator',username:'admin',password:secret('admin')},sites:profile.sites});
 for(const [name,role,where] of [['lagos.admin','Branch admin',['LAG']],['lagos.sales','Sales',['LAG']],['abuja.sales','Sales',['ABJ']],['phc.sales','Sales',['PHC']],['accounts','Accounts',sites],['lagos.warehouse','Warehouse',['LAG']],['cashier','Cashier',['LAG']],['purchasing','Purchasing',sites]])
  await admin.do('users.save',{user:{username:name,name:`Trial ${role}`,role,permissions:access.roles[role],sites:where,active:true,password:secret(name)}});
 for(const [code,name,group] of CATEGORIES)await save('categories',{code,name,group});
 for(const [code,name,...subBrands] of BRANDS)await save('brands',{code,name,subBrands});
 await save('taxes',{code:'SAMPLE',name:'Sample tax, not advice',rates:[{from:'2020-01-01',rate:'7.5'}]});await save('rules',{rule:'LOCAL',level:'NORMAL',tax:'SAMPLE'});
 for(const [code,name] of [['6100','Rent'],['6200','Fuel and transport'],['6300','Salaries'],['6400','Repairs']])await save('accounts',{code,name,type:'Expense'});
 for(const [code,name,rate] of [['EUR','Euro','1650'],['GBP','Pound Sterling','1900']])await save('currencies',{code,name,rates:[{from:ago(60),rate}]});
 await save('currencies',{code:'USD',name:'US Dollar',rates:[{from:ago(420),rate:'1400'},{from:ago(60),rate:'1500'}]});
 for(const one of GOODS)await save('products',{code:one.code,name:one.name,category:one.category,brand:BRANDS[one.brand][0],subBrand:BRANDS[one.brand][2+one.sub],unit:'PCS',boxUnit:one.box>1?'CTN':'',boxSize:String(one.box),boxPrice:'',price:String(one.price),purchasePrice:String(one.cost),taxLevel:one.care?'NORMAL':'',stock:true,expiry:one.keeps>0,negative:false,minimums:Object.fromEntries(sites.map((site,at)=>[site,String(Math.round(one.least/(at+1)))]))});
 const customers=[];for(const [at,site] of profile.sites.entries())for(const [n,shop] of ['Sample Supermarket','Sample Mini Mart','Sample Beauty Store','Sample Wholesale'].entries()){const code=`C-${site.code}${n+1}`;customers.push([code,at]);await save('customers',{code,name:`${shop} ${site.name}`,phone:'',email:`${code.toLowerCase()}@shops.example`,address:site.name,taxNumber:'',taxRule:'LOCAL',credit:'Free',limit:'5000000',...SPOTS[code]})}
 for(const [code,name] of [['S-FOOD','Sample Foods Supplier'],['S-CARE','Sample Cosmetics Supplier']])await save('suppliers',{code,name,phone:'',email:'',address:'',taxNumber:'',taxRule:''});
 const make=async(kind,rest)=>(await admin.do('create',{kind,...rest})).document,post=(kind,number)=>admin.do('post',{kind,number}),every=lines=>lines.map((line,at)=>({line:at+1,quantity:line.quantity}));

 // Goods are bought four times a year for every branch, and sold every month. The app delivers nothing that has expired by today,
 // so old batches get a date that is still ahead
 let bills=0;
 for(let month=MONTHS-1;month>=0;month--){
  const first=month*30+29,date=ago(first);
  if(month%3===1||month===MONTHS-1)for(const [at,site] of sites.entries())for(const party of ['S-FOOD','S-CARE']){
   const wanted=GOODS.filter(one=>one.care===(party==='S-CARE')&&(one.speed>0||month===MONTHS-1)),lines=wanted.map(one=>({product:one.code,pack:'unit',quantity:String(Math.round((one.least*.35+one.speed*34)/(at*.6+1))),grossPrice:String(Math.round(one.cost*(1+(MONTHS-month)*.004))),discount:''}));
   const order=await make('porder',{party,site,date,lines}),receipt=await make('receipt',{order:order.number,date,lines:every(order.lines).map((line,n)=>({...line,...(wanted[n].keeps?{lot:`L${date.replaceAll('-','').slice(2)}${site}`,expiry:[expires(first,wanted[n].keeps),ago(-40-month*3)].sort()[1]}:{})}))});
   const bill=await make('pinvoice',{move:receipt.number,date,reference:`Sample ${++bills}`});await post('pinvoice',bill.number);
   if(month>1){const paid=await make('ppayment',{order:order.number,amount:order.total,date:ago(first-15)});await post('ppayment',paid.number)}
  }
  for(const [party,at] of customers)for(let n=0;n<(at===0?2:1);n++){
   if(chance()<.12)continue;const days=month*30+between(0,27),chosen=new Set(),size=between(2,4);while(chosen.size<size){const one=GOODS[between(0,GOODS.length-2)];if(chance()*4<one.speed)chosen.add(one)}
   const lines=[...chosen].map(one=>{const boxed=one.box>1&&chance()<.6;return {product:one.code,pack:boxed?'box':'unit',quantity:String(boxed?between(1,Math.max(1,Math.ceil(one.speed*20/one.box))):between(3,one.speed*9)),grossPrice:String(boxed?one.price*one.box:one.price),discount:''}});
   const order=await make('order',{party,site:sites[at],date:ago(days),category:'Normal',lines}),delivery=await make('delivery',{order:order.number,date:ago(days),lines:every(order.lines)});
   try{await admin.do('validate',{number:delivery.number})}catch(problem){if(!/in stock at/.test(problem.message))throw problem;await admin.do('delete',{kind:'delivery',number:delivery.number});continue} // Sold out: the order stays open
   const bill=await make('invoice',{move:delivery.number,date:ago(days)});await post('invoice',bill.number);
   if(days>25&&chance()<.85){const paid=await make('payment',{order:order.number,amount:chance()<.8?bill.total:String(Math.round(Number(bill.total)/2)),date:ago(Math.max(days-between(3,24),0))});await post('payment',paid.number)}
  }
 }
 await save('accounts',{code:'3000',name:'Capital',type:'Equity'});await admin.do('journal',{site:'LAG',date:ago(MONTHS*30),description:'Capital paid in',lines:[{account:'1000',debit:'45000000'},{account:'3000',credit:'45000000'}]});await admin.do('journal',{site:'LAG',date:ago(1),description:'Cash for the front desk',lines:[{account:'1010',debit:'50000'},{account:'1000',credit:'50000'}]});
 // Rent, wages and the rest, paid from the bank every month
 for(let month=5;month>=0;month--)for(const [at,site] of sites.entries())for(const [account,description,amount] of [['6100','Rent of the branch',90000],['6200','Fuel for the delivery vans',35000],['6300','Wages',210000]]){const paid=await make('expense',{site,date:ago(month*30+3),account,description,amount:String(Math.round(amount/(at*.4+1))),method:'Bank transfer'});await post('expense',paid.number)}
 // What waits for someone today: quotes, orders to deliver, invoices, samples, discounts, and old batches
 const line=(product,quantity,price,more={})=>({product,pack:'unit',quantity:String(quantity),grossPrice:String(price),discount:'',...more});
 for(const [at,site] of sites.entries()){
  await make('stockin',{site,description:'Stock for the trial',lines:GOODS.filter(one=>one.speed!==1).map(one=>({product:one.code,pack:'unit',quantity:String(Math.max(20,Math.round(one.least*(one.speed===2?.1:1.1)/(at+1)))),...(one.keeps?{lot:'FRESH'+site,expiry:expires(0,one.keeps)}:{})}))});
  await make('stockin',{site,description:'Old batches found',lines:[{product:'MILK-K',pack:'unit',quantity:String(18-at*4),lot:'OLD'+site,expiry:ago(9+at)},{product:'JUICE-1',pack:'unit',quantity:String(36-at*8),lot:'SOON'+site,expiry:ago(-20-at*11)}]});
  const order=await make('order',{party:`C-${site}1`,site,category:'Normal',lines:[line('SOAP-3',10,1500),line('COLA-50',2,14400,{pack:'box'}),line('CREAM-D',1,0,{sample:true})]}),delivery=await make('delivery',{order:order.number,lines:every(order.lines)});await admin.do('validate',{number:delivery.number});await make('invoice',{move:delivery.number});
  await make('quote',{party:`C-${site}2`,site,valid:ago(-14),lines:[line('RICE-25',5,43000)]});await make('order',{party:`C-${site}4`,site,category:'Normal',lines:[line('OIL-1',24,2900)]});
 }
 const sales=new Person();await sales.do('signin',{username:'lagos.sales',password:secrets['lagos.sales']});const open=(await admin.do('documents.list',{kind:'invoice'})).documents.filter(one=>!one.posted);
 await sales.do('discount.ask',{number:open.find(one=>one.site==='LAG').number,percent:'5',reason:'Regular customer'});await admin.do('discount.ask',{number:open.find(one=>one.site==='ABJ').number,percent:'3',reason:'Late delivery'});
 const dollars=await make('order',{party:'C-LAG4',site:'LAG',category:'Normal',currency:'USD',lines:[line('RICE-5',20,6.8)]});await make('payment',{order:dollars.number,amount:'50'});
 // The cashier of Lagos works today: a cash register, what came in, what was paid out of it, and an expense in euros
 const cashier=new Person();await cashier.do('signin',{username:'cashier',password:secrets.cashier});await cashier.do('create',{kind:'register',site:'LAG',opening:'50000',openedFrom:'Bank transfer',description:'Deposit for the account opening'});
 for(const [n,method] of ['Cash','Card','Cash','Bank transfer'].entries()){const shop=`C-LAG${n%3+1}`,item=[['COLA-50',24,600],['CREAM-D',4,5200],['JUICE-1',12,1800],['SOAP-3',10,1500]][n],ordered=await make('order',{party:shop,site:'LAG',category:'Normal',lines:[line(...item)]}),paid=(await cashier.do('create',{kind:'payment',order:ordered.number,amount:ordered.total,method})).document;if(n===1)await post('payment',paid.number)}
 await cashier.do('create',{kind:'expense',site:'LAG',account:'6200',amount:'7500',description:'Fuel for the generator',method:'Cash'});await make('expense',{site:'LAG',account:'6400',amount:'120',currency:'EUR',description:'Part for the cold room',method:'Card'});
 await more(admin);
 // From now on the branches order from the head office in Abuja: one order waits there, and one was sent in part
 await admin.do('company.save',{company:{...(await admin.do('company.get')).company,headOffice:'ABJ'}});
 await make('porder',{site:'LAG',reference:'For the weekend',lines:[{product:'RICE-5',pack:'unit',quantity:'20'},{product:'COLA-50',pack:'box',quantity:'2'}]});
 const south=await make('porder',{site:'PHC',lines:[{product:'SOAP-3',pack:'unit',quantity:'24'},{product:'OIL-1',pack:'unit',quantity:'12'}]});await make('transfer',{order:south.number,description:'First part',lines:[{line:1,quantity:'12'}]});
 writeFileSync(join(folder,'sign-in.txt'),`Trial company, sample data only: http://127.0.0.1:${PORT}\n\n${Object.entries(secrets).map(([name,secret])=>`${name.padEnd(18)}${secret}`).join('\n')}\n`,{mode:0o600});
}
if(!existsSync(path)){
 if(existsSync(making))throw new Error(`An earlier try did not finish. Move this folder to the Trash and try again: ${folder}`);
 console.log('Making the trial company..');const child=await serve(making,true);
 await fill();await new Promise(done=>{child.once('exit',done);child.kill()});
 const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(making);db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE');db.close();renameSync(making,path);
}
await serve(path);console.log(`The trial company is open: http://127.0.0.1:${PORT}\nUser names and passwords: ${join(folder,'sign-in.txt')}`);
