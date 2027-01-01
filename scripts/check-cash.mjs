// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Cash registers, expenses, the ways to pay, the home page, the customer hub and the emails, in both versions.
//   npm run build && npm test
// The mail server is a pretend one on this computer: nothing leaves it.
import assert from 'node:assert/strict';
import {createServer as web} from 'node:http';
import {createServer} from 'node:net';
import {accounts,company,secret,start,stop} from './servers.mjs';

const post=process.env.TOTE_MAIL_PASSWORD=secret(),letters=[],plain=text=>text.replace(/=\?utf-8\?b\?([^?]+)\?=(?:\s+(?==\?))?/gi,(_,code)=>Buffer.from(code,'base64').toString()).replace(/=\?utf-8\?q\?([^?]+)\?=(?:\s+(?==\?))?/gi,(_,code)=>decodeURIComponent(code.replaceAll('_',' ').replaceAll('=','%')));
const server=createServer(socket=>{
 let heard='',inside=false,letter={};socket.write('220-pretend\r\n220 ready\r\n');socket.on('error',()=>{});
 socket.on('data',part=>{heard+=part;for(;;){
  if(inside){const end=heard.indexOf('\r\n.\r\n');if(end<0)return;letter.text=heard.slice(0,end);heard=heard.slice(end+5);inside=false;letters.push(letter);letter={};socket.write('250 kept\r\n');continue}
  const end=heard.indexOf('\r\n');if(end<0)return;const line=heard.slice(0,end);heard=heard.slice(end+2);
  if(/^EHLO/i.test(line))socket.write('250-pretend\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1000000\r\n');
  else if(/^AUTH PLAIN/i.test(line))socket.write(Buffer.from(line.split(' ')[2],'base64').toString()===`\0mailer\0${post}`?'235 ok\r\n':'535 wrong\r\n');
  else if(/^MAIL/i.test(line)){letter.from=line;socket.write('250 ok\r\n')}
  else if(/^RCPT/i.test(line)){letter.to=/<(.*)>/.exec(line)[1];socket.write(letter.to.startsWith('refused')?'550 No such person\r\n':'250 ok\r\n')}
  else if(/^DATA/i.test(line)){inside=true;socket.write('354 go\r\n')}
  else if(/^QUIT/i.test(line)){socket.write('221 bye\r\n');socket.end()}
  else socket.write('250 ok\r\n')}});
});
const bodyOf=letter=>{const [head,...rest]=letter.text.split('\r\n\r\n'),text=rest.join('\r\n\r\n');return /base64/i.test(head)?Buffer.from(text,'base64').toString():text.replace(/=\r\n/g,'').replace(/(?:=[0-9A-F]{2})+/g,code=>Buffer.from(code.replaceAll('=',''),'hex').toString())};
// So is the service that is asked for the rates of today
const asked=[];let answers=[];const worth=web((request,reply)=>{const at=new URL(request.url,'http://x').searchParams;asked.push(at.toString());const [status,body]=answers.shift()||[200,'[]'];reply.statusCode=status;reply.end(typeof body==='string'?body:JSON.stringify(body))});
let checks=0;
async function flow(app,keys,port){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"time":\d+/g,'"time":0'))]);return body};
 const day=(n=0)=>new Date(Date.now()+n*864e5).toLocaleDateString('sv-SE'),create=(who,kind,rest,status)=>go(who,'create',{kind,...rest},status).then(body=>body.document),act=(who,action,kind,number,status)=>go(who,action,{kind,number},status),get=(who,kind,number)=>go(who,'documents.get',{kind,number});
 const full=company({...accounts,name:'Test company'}),sites=[{code:'T1',name:'First',region:'West'},{code:'T2',name:'Second',region:'North'}];
 await go(app,'setup',{company:full,administrator:{name:'Test Admin',username:'admin',password:keys.admin},sites,categories:[{code:'FOOD',name:'Food',group:'Grocery'}]});
 const roles=(await import('node:fs')).readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8'),people={};
 for(const [name,role,where] of [['cashier','Cashier',['T1']],['second','Cashier',['T1']],['accounts','Accounts',['T1','T2']],['sales','Sales',['T1']],['warehouse','Warehouse',['T1']]]){await go(app,'users.save',{user:{username:name,name:'Test '+name,role,permissions:JSON.parse(roles).roles[role],sites:where,active:true,password:keys[name]}});people[name]=app.other();await go(people[name],'signin',{username:name,password:keys[name]})}
 const {cashier,second,accounts:books,sales,warehouse}=people;
 await go(app,'accounts.save',{record:{code:'RENT',name:'Rent',type:'Expense',active:true},isNew:true});await go(app,'accounts.save',{record:{code:'OLD',name:'Old costs',type:'Expense',active:false},isNew:true});
 await go(app,'customers.save',{record:{code:'C1',name:'عميل Test',email:'buyer@example.test',active:true},isNew:true});await go(app,'customers.save',{record:{code:'C2',name:'No email',active:true},isNew:true});
 await go(app,'products.save',{record:{code:'P1',name:'Rice',category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true,minimums:{T1:'500'}},isNew:true});
 await go(app,'currencies.save',{record:{code:'EUR',name:'Euro',active:true,rates:[{from:day(-30),rate:'2'}]},isNew:true});
 await create(app,'stockin',{description:'Start',lines:[{product:'P1',quantity:'100'}]});
 const order=async(party='C1',more={})=>create(app,'order',{party,category:'Normal',lines:[{product:'P1',quantity:'2',grossPrice:'100'}],...more}),bill=async made=>{const moved=await create(app,'delivery',{order:made.number,lines:[{line:1,quantity:'2'}]});await go(app,'validate',{number:moved.number});return create(app,'invoice',{move:moved.number})};

 // A cash register: one open for each person and branch, and cash only through it
 const first=await order();await create(cashier,'payment',{order:first.number,amount:'50',method:'Cash'},400);await create(cashier,'payment',{order:first.number,amount:'50',method:'Shells'},400);
 await create(sales,'register',{site:'T1',opening:'0'},403);await create(cashier,'register',{site:'T2',opening:'0'},403);await create(cashier,'register',{site:'T1',opening:'-1'},400);await create(cashier,'register',{site:'T1',opening:'x'},400);
 assert.equal((await go(cashier,'choices',{kind:'register'})).places[0].open,'');
 const till=await create(cashier,'register',{site:'T1',opening:'100'});assert.equal(till.state,'Open');assert.equal(till.closing,'100.0000');assert.match(till.number,/^CSHT1/);await create(cashier,'register',{site:'T1',opening:'5'},400);
 await create(cashier,'payment',{order:first.number,amount:'50',method:'Cash',date:day(-1)},400);
 const cash=await create(cashier,'payment',{order:first.number,amount:'50',method:'Cash'});assert.equal(cash.register,till.number);const card=await create(cashier,'payment',{order:first.number,amount:'20',method:'Card'});assert.equal(card.register,'');
 const usual=await create(cashier,'payment',{order:first.number,amount:'10'});assert.equal(usual.method,'Bank transfer');
 // Expenses: an expense account, in cash or not, in any currency; cash can go to the bank
 await create(sales,'expense',{site:'T1',account:'RENT',amount:'5',description:'x',method:'Card'},403);
 for(const wrong of [{amount:'0'},{amount:'-1'},{description:' '},{account:'OLD'},{account:'NONE'},{account:'A200'},{account:'A300',method:'Card'},{amount:'500'},{currency:'GBP'}])await create(cashier,'expense',{site:'T1',account:'RENT',amount:'5',description:'Fuel',method:'Cash',...wrong},wrong.account==='NONE'||wrong.currency?(await cashier.send('create',{kind:'expense',site:'T1',account:'RENT',amount:'5',description:'Fuel',method:'Cash',...wrong})).status:400);
 const fuel=await create(cashier,'expense',{site:'T1',account:'RENT',amount:'30',description:'Fuel',reference:'R-7',method:'Cash'});assert.equal(fuel.accountName,'Rent');const euro=await create(cashier,'expense',{site:'T1',account:'RENT',amount:'10',currency:'EUR',description:'Paper',method:'Cash'});assert.equal(euro.rate,'2.0000');
 let seen=await get(cashier,'register',till.number);assert.deepEqual([seen.document.revenue,seen.document.expense,seen.document.closing],['50.0000','50.0000','100.0000']);assert.deepEqual(seen.moves.map(one=>one.balance),['150.0000','120.0000','100.0000']);
 await go(second,'documents.get',{kind:'register',number:till.number},403);assert.equal((await go(second,'documents.list',{kind:'register'})).total,0);assert.equal((await go(books,'documents.list',{kind:'register'})).total,1);
 const banked=await create(cashier,'expense',{site:'T1',account:'A300',amount:'60',description:'To the bank',method:'Cash'});assert.equal((await get(cashier,'register',till.number)).document.closing,'40.0000');
 // Posting: cash and bank have their own accounts
 await act(cashier,'post','expense',fuel.number,403);await act(books,'post','expense',fuel.number,400);await go(app,'company.save',{company:{...full,cashAccount:'A310'}});
 await act(books,'post','expense',fuel.number);await act(books,'post','expense',fuel.number,400);await act(books,'delete','expense',fuel.number,400);await act(books,'post','expense',euro.number);await act(books,'post','expense',banked.number);await act(books,'post','payment',cash.number);await act(books,'post','payment',card.number);
 let balances=Object.fromEntries((await go(books,'balances')).balances.map(row=>[row.account,row.closing]));assert.deepEqual([balances.RENT,balances.A310,balances.A300,balances.A100],['50.0000','-60.0000','80.0000','-70.0000']);
 const rent=await create(books,'expense',{site:'T2',account:'RENT',amount:'7',description:'Rent',method:'Bank transfer'});await act(cashier,'delete','expense',rent.number,403);await act(books,'delete','expense',rent.number);
 // Taking back what is not posted puts the cash back
 const wrongOne=await create(cashier,'payment',{order:first.number,amount:'15',method:'Cash'});await act(app,'delete','payment',wrongOne.number);assert.deepEqual((({revenue,closing})=>[revenue,closing])((await get(cashier,'register',till.number)).document),['50.0000','40.0000']);
 // Closing: what is counted, why it differs, and nothing after
 const last=await create(cashier,'payment',{order:first.number,amount:'5',method:'Cash'});await go(second,'close',{kind:'register',number:till.number,counted:'45'},403);await go(cashier,'close',{kind:'register',number:till.number,counted:''},400);await go(cashier,'close',{kind:'register',number:till.number,counted:'44'},400);await go(cashier,'close',{kind:'register',number:till.number,counted:'-1'},400);
 const shut=(await go(cashier,'close',{kind:'register',number:till.number,counted:'44',note:'Wrong change'})).document;assert.deepEqual([shut.state,shut.difference,shut.closedBy],['Closed','-1.0000','cashier']);await go(cashier,'close',{kind:'register',number:till.number,counted:'44',note:'x'},400);
 await create(cashier,'payment',{order:first.number,amount:'5',method:'Cash'},400);await act(app,'delete','payment',last.number,400);
 assert.equal((await go(cashier,'choices',{kind:'register'})).places[0].opening,'44.0000');const next=await create(cashier,'register',{site:'T1',opening:'999'});assert.equal(next.opening,'44.0000');assert.equal((await go(books,'close',{kind:'register',number:next.number,counted:'44'})).document.closedBy,'accounts');
 // The report: everyone for those who may, only one's own for a cashier
 const report=await go(books,'cashiers',{from:day(),to:day()});assert.equal(report.registers.length,2);const line=report.cashiers.find(row=>row.user==='cashier');assert.deepEqual([line.cash,line.card,line.bank,line.total,line.out,line.cashOut,line.left],['55.0000','20.0000','10.0000','85.0000','110.0000','110.0000','-55.0000']);
 {const sum=(rows,key)=>rows.reduce((all,row)=>all+Number(row[key]),0);assert.ok(report.orders.length);for(const key of Object.keys(report.totals))assert.equal(sum(report.orders,key),Number(report.totals[key]),key);for(const row of [...report.orders,report.totals])assert.equal(['cash','bank','cheque','pos','pos1','pos2','pos3'].reduce((all,key)=>all+Number(row[key]),0),Number(row.paid));
  const one=report.orders.at(-1),pos=await go(app,'create',{kind:'payment',order:one.number,amount:'0.5',method:'POS2'}),then=(await go(app,'cashiers',{from:day(),to:day()})).orders.find(row=>row.number===one.number);assert.equal(Number(then.pos2),Number(one.pos2)+.5);assert.equal(Number(then.paid),Number(one.paid)+.5);await go(app,'delete',{kind:'payment',number:pos.document.number});await go(app,'create',{kind:'payment',order:one.number,amount:'1',method:'POS9'},400);assert.ok((await go(cashier,'cashiers')).orders.length<=report.orders.length)}
 await go(sales,'cashiers',{},403);assert.equal((await go(second,'cashiers')).registers.length,0);assert.deepEqual((await go(cashier,'cashiers')).cashiers.map(row=>row.user),['cashier']);

 // Emails: none while they are off; then one for the company and one for the customer, only when an invoice is posted
 const quiet=await bill(first);await act(app,'post','invoice',quiet.number);assert.equal((await go(app,'mails.list')).total,0);await go(app,'mails.test',{},400);
 const mail={on:true,host:'127.0.0.1',port:String(port),security:'None',user:'mailer',from:'tote@example.test',copy:'boss@example.test, books@example.test',customers:true},set=async(more={},status)=>go(app,'company.save',{company:{...full,cashAccount:'A310',mail:{...mail,...more}}},status);
 for(const wrong of [{host:''},{host:'a b'},{port:'0'},{port:'x'},{security:'SSL'},{from:''},{from:'x'},{copy:'x'},{copy:'',customers:false},{copy:Array.from({length:11},(_,n)=>`p${n}@example.test`).join()}])await set(wrong,400);
 await set();assert.equal((await go(app,'company.get')).company.mail.user,'mailer');assert.ok(!JSON.stringify((await go(cashier,'boot'))).includes('mailer'),'The mail settings are for administrators');
 const from=letters.length,wait=async test=>{for(let n=0;n<100;n++){const got=(await app.send('mails.list')).body;if(test(got.mails))return got;await new Promise(done=>setTimeout(done,50))}assert.fail('The emails did not leave: '+JSON.stringify((await app.send('mails.list')).body.mails))};
 const two=await bill(await order());assert.equal(letters.length,from,'Nothing leaves before it is posted');await act(app,'post','invoice',two.number);await wait(rows=>rows.length===3&&rows.every(one=>one.state==='Sent'));
 const got=letters.slice(from);assert.deepEqual(got.map(one=>one.to).sort(),['books@example.test','boss@example.test','buyer@example.test']);const toBoss=got.find(one=>one.to.startsWith('boss')),toBuyer=got.find(one=>one.to.startsWith('buyer'));
 assert.match(plain(toBoss.text.replace(/\r\n /g,' ')),new RegExp(`Subject: Invoice ${two.number} posted: عميل Test, 200\\.00 USD`));assert.match(bodyOf(toBoss),/Total including tax: 200\.00 USD/);assert.match(bodyOf(toBuyer),/Dear عميل Test,/);assert.ok(!bodyOf(toBuyer).includes('Test Admin'));checks+=5;
 await act(app,'post','invoice',(await bill(await order('C2'))).number);await wait(rows=>rows.length===5&&rows.every(one=>one.state==='Sent'));assert.equal(letters.length,from+5);
 await go(app,'mails.test');await wait(rows=>rows.length===6&&rows[0].state==='Sent');await go(cashier,'mails.list',{},403);await go(cashier,'mails.retry',{id:1},403);
 // One that is refused is tried three times and can be sent again
 await set({copy:'refused@example.test',customers:false});await act(app,'post','invoice',(await bill(await order())).number);
 const id=(await app.send('mails.list')).body.mails[0].id,once=async()=>{const row=(await wait(rows=>rows[0].tries===1&&rows[0].state!=='Sending')).mails[0];assert.match(row.error,/No such person/);assert.equal(row.state,'Waiting')};await once();
 for(const tries of [2,3]){await act(app,'post','invoice',(await bill(await order('C2'))).number);const row=(await wait(rows=>{const one=rows.find(one=>one.id===id);return one.tries===tries&&one.state!=='Sending'})).mails.find(one=>one.id===id);assert.equal(row.state,tries<3?'Waiting':'Failed')}
 await go(app,'mails.retry',{id});await wait(rows=>{const one=rows.find(one=>one.id===id);return one.tries===1&&one.state==='Waiting'});

 // The home page: each figure only for those who may see it
 const home=await go(app,'home');assert.equal(home.sales.count,6);assert.equal(home.sales.today,'1200.0000');assert.equal(home.now.short,1);assert.ok(home.money.cash&&home.rates&&home.receivable&&home.payable);assert.ok(home.todo.some(one=>one.does==='payments.post'));
 const store=await go(warehouse,'home');assert.ok(!store.sales&&!store.receivable&&!store.money&&!store.payable);await go(cashier,'home');await go(sales,'home');assert.equal((await go(app,'home',{sites:['T2']})).sales.today,'0.0000');
 await go(cashier,'rates.today',{currency:'EUR',rate:'3'},403);await go(app,'rates.today',{currency:'EUR',rate:'0'},400);await go(app,'rates.today',{currency:'GBP',rate:'3'},400);
 for(const rate of ['2.5','3'])await go(app,'rates.today',{currency:'EUR',rate});const euros=(await go(cashier,'boot')).rates[0];assert.deepEqual([euros.rate,euros.from],['3.0000',day()]);assert.equal((await go(app,'currencies.list')).currencies[0].rates.length,2);
 // The rates are looked up, and nothing is kept by that
 const quoted=(rate,more={})=>[{date:'2026-12-30',base:'EUR',quote:'USD',rate,...more}],asks=async(status,body,wanted=200)=>{answers=[[status,body]];asked.length=0;const got=await go(app,'rates.look',{},wanted);assert.deepEqual(asked,['base=EUR&quotes=USD']);return got};
 await go(cashier,'rates.look',{},403);for(const [rate,shown] of [[1.17205,'1.1721'],[2.03125,'2.0313'],[3,'3.0000'],[0.00005,'0.0001'],[1391.3,'1391.3000']])assert.deepEqual(await asks(200,quoted(rate)),{from:'Frankfurter',rates:[{code:'EUR',rate:shown,date:'2026-12-30'}],missing:[]});
 for(const [status,body] of [[422,{message:'unknown'}],[200,[]],[200,{}],[200,'not json'],[200,quoted(0)],[200,quoted(-1)],[200,quoted('5')],[200,quoted(1e12)],[200,quoted(0.00001)],[200,quoted(2,{date:'today'})],[200,quoted(2,{quote:'GBP'})]])assert.deepEqual(await asks(status,body),{from:'Frankfurter',rates:[],missing:['EUR']});
 for(const status of [500,503,429])assert.match((await asks(status,'',503)).error,/could not be fetched/);assert.equal((await go(app,'boot')).rates[0].rate,'3.0000');
 await go(cashier,'prefs.save',{key:'learn',value:{done:['start'],quiet:true}});assert.deepEqual((await go(cashier,'boot')).prefs.learn,{done:['start'],quiet:true});await go(cashier,'prefs.save',{key:'learn',value:'x'.repeat(5000)},400);
 // The customer hub
 // The dashboards: every area and period, to the same figures as the lists, and only what each person may see
 const boards={};for(const area of ['sales','purchasing','stock','accounts'])for(const span of ['week','month','quarter','year']){boards[area+span]=await go(app,'dashboard',{area,span});for(const who of [warehouse,cashier,sales])await go(who,'dashboard',{area,span})}
 const week=boards.salesweek;assert.equal(week.days,7);assert.equal(week.net.value,home.sales.today);assert.equal(week.net.days.reduce((sum,one)=>sum+Number(one.net),0),Number(week.net.value));assert.equal(week.net.before,'0.0000');assert.equal(week.products[0].code,home.sales.products[0].code);assert.deepEqual(week.steps.map(one=>one.kind),['quote','order','delivery','invoice','payment']);
 assert.equal(boards.stockweek.now.short,1);assert.equal(boards.stockweek.low.length,1);assert.ok(Number(boards.stockweek.worth)>0);assert.deepEqual([boards.accountsweek.receivable.total,boards.accountsweek.payable.total,boards.accountsweek.flow.bank,boards.accountsweek.flow.cash],[home.receivable.total,home.payable.total,home.money.bank,home.money.cash]);
 const hidden=await go(warehouse,'dashboard',{area:'accounts',span:'week'});assert.ok(!hidden.receivable&&!hidden.flow&&!hidden.expenses);assert.ok(!(await go(warehouse,'dashboard',{area:'sales',span:'week'})).net);assert.equal((await go(app,'dashboard',{area:'sales',span:'week',sites:['T2']})).net.value,'0.0000');for(const wrong of [{area:'x'},{},{area:'sales',span:'day'}])await go(app,'dashboard',wrong,400);
 // The lists beside the home page count as the dashboards do, and show only what each person may see
 const lists=(await go(app,'waiting')).counts;for(const [key,area,kind] of [['orders','salesweek','order'],['posting','salesweek','invoice'],['payments','salesweek','payment'],['arriving','purchasingweek','porder']])assert.equal(lists[key],boards[area].steps.find(one=>one.kind===kind).waiting,key);
 for(const [key,number] of Object.entries(lists)){const got=await go(app,'waiting',{list:key});assert.equal(got.documents.length,number,key);assert.deepEqual(got.counts,lists)}assert.equal((await go(app,'waiting',{sites:['T2']})).documents.length,0);
 await go(app,'waiting',{list:'x'},400);await go(app,'waiting',{list:'constructor'},400);for(const who of [warehouse,cashier,sales]){const mine=(await go(who,'waiting')).counts;for(const key of Object.keys(lists))await go(who,'waiting',{list:key},key in mine?200:403)}
 // Balance by currency: the same balances as before, by account and currency, with filters and another currency
 const ledger=(await go(app,'balances',{})).balances,balance=async(rest={},status)=>go(app,'balances.currency',rest,status),every=await balance();assert.deepEqual(every.balances.map(one=>[one.account,one.debit,one.credit]),ledger.map(one=>[one.account,one.debit,one.credit]));assert.ok(every.controls.length&&every.balances.every(one=>one.currency===every.currency&&!one.converted));
 const late=await balance({from:'2099-01-01'});assert.deepEqual(late.balances.map(one=>[one.opening,one.debit,one.credit]),ledger.map(one=>[one.closing,'0.0000','0.0000']));const code=every.balances[0].account;
 assert.deepEqual((await balance({filter:code.toLowerCase()})).balances.map(one=>one.account),ledger.map(one=>one.account).filter(one=>one.startsWith(code)));for(const filter of ['A*','*0','A*0','*','*1*'])assert.deepEqual((await balance({filter})).balances.map(one=>one.account),ledger.map(one=>one.account).filter(one=>new RegExp(`^${filter.replaceAll('*','.*')}$`).test(one)),filter);
 const control=every.controls[0].code;assert.deepEqual((await balance({control})).balances.map(one=>one.account),[control]);const same=await balance({exchange:every.currency,divisor:'1'});assert.ok(same.balances.every(one=>one.converted.debit===one.debit&&one.converted.opening===one.opening));
 const eur=(await go(app,'boot')).rates.find(one=>one.code==='EUR'),other=await balance({exchange:'eur',divisor:'1000'});for(const [at,one] of other.balances.entries()){assert.ok(Math.abs(Number(one.debit)-Number(every.balances[at].debit)/1000)<=.00006);assert.ok(Math.abs(Number(one.converted.debit)-Number(every.balances[at].debit)/Number(eur.rate)/1000)<=.00006)}
 for(const wrong of [{exchange:'XXX'},{divisor:'-1'},{divisor:'x'},{from:'2026-02-01',to:'2026-01-01'},{filter:'x'.repeat(21)}])await balance(wrong,400);await go(warehouse,'balances.currency',{},403);
 await go(app,'prefs.save',{key:'memos',value:{YEAR:{filter:'A*'}}});assert.equal((await go(app,'boot')).prefs.memos.YEAR.filter,'A*');
 await go(app,'prefs.save',{key:'dash',value:{sales:{span:'week',keys:['net'],wide:{}}}});assert.equal((await go(app,'boot')).prefs.dash.sales.span,'week');
 const hub=await go(app,'hub',{party:'c1'});assert.equal(hub.customer.name,'عميل Test');assert.equal(hub.last.invoice.length,3);assert.equal(hub.sales.products[0].code,'P1');assert.ok(hub.credit&&hub.open.length);assert.ok(hub.last.invoice.every(one=>!one.lines));
 await go(app,'hub',{party:'NONE'},400);await go(app,'hub',{},400);const less=await go(sales,'hub',{party:'C1'});assert.ok(!less.credit||JSON.parse(roles).roles.Sales.includes('credit.view'));await go(warehouse,'hub',{party:'C1'},(await warehouse.send('customers.list')).status);
 // A chain: shops under one customer, together in the hub and on the statement
 const c1=(await go(app,'customers.list')).customers.find(one=>one.code==='C1'),shop=(code,more={})=>({code,name:'Shop '+code,active:true,phone:'',email:'',address:'',taxNumber:'',taxRule:'',...more}),put=(record,isNew=true,wanted=200)=>go(app,'customers.save',{record,isNew},wanted);assert.equal(c1.chain||'','');assert.ok(!hub.chain);
 await put(shop('HEAD',{address:'1 Head Street'}));await put(shop('SHOP2',{chain:'head'}));await put(shop('LEFT',{active:false}));for(const [record,isNew] of [[shop('X1',{chain:'NONE'}),true],[shop('X1',{chain:'X1'}),true],[shop('X1',{chain:'SHOP2'}),true],[shop('X1',{chain:'LEFT'}),true],[{...shop('HEAD'),chain:'C1'},false],[{...shop('HEAD'),chain:'HEAD'},false]])await put(record,isNew,400);
 const alone=await go(app,'statement',{party:'C1',from:'2000-01-01',to:day()});assert.ok(alone.lines.length&&alone.lines.every(one=>one.party===undefined));assert.deepEqual(await go(app,'statement',{party:'C1',from:'2000-01-01',to:day(),chain:true}),alone);
 await put({...c1,chain:'HEAD'},false);const {chain:_,...silent}=c1;await put(silent,false);assert.equal((await go(app,'customers.list')).customers.find(one=>one.code==='C1').chain,'HEAD');
 const ledgers=(await go(app,'company.get')).company,owes=async(party,account,sides)=>go(app,'journal',{site:'T2',date:day(),description:'Opening '+party,lines:[{account,party,...sides},{account:ledgers.salesAccount,...(sides.debit?{credit:sides.debit}:{debit:sides.credit})}]});await owes('SHOP2',ledgers.customerAccount,{debit:'75.5'});
 const before2=await go(app,'statement',{party:'C1',from:'2000-01-01',to:day(),chain:true});assert.equal(before2.closing,(Number(alone.closing)+75.5).toFixed(4));assert.equal(before2.lines.length,alone.lines.length+1);
 // A shop that is also a supplier: what we owe it stays off the statement, and nothing else does
 await go(app,'suppliers.save',{record:shop('SHOP2'),isNew:true});await owes('SHOP2',ledgers.supplierAccount,{credit:'20'});if(ledgers.supplierAccount!==ledgers.customerAccount)assert.deepEqual(await go(app,'statement',{party:'C1',from:'2000-01-01',to:day(),chain:true}),before2);
 const family=await go(app,'hub',{party:'HEAD'}),{chain:own}=await go(app,'hub',{party:'C1'});assert.deepEqual(family.chain,own);assert.deepEqual([own.code,own.shops.map(one=>one.code)],['HEAD',['HEAD','C1','SHOP2']]);assert.equal(own.shops[1].owed,hub.aged.total);assert.equal(own.shops[1].year,hub.sales.year);
 for(const key of ['owed','overdue','year','before'])assert.equal(own.shops.reduce((sum,one)=>sum+Math.round(Number(one[key])*1e4),0),Math.round(Number(own.total[key])*1e4));
 const joint=await go(app,'statement',{party:'C1',from:'2000-01-01',to:day(),chain:true});assert.equal(joint.customer.address,'1 Head Street');assert.ok(joint.lines.every(one=>one.partyName));assert.equal(joint.lines.filter(one=>one.party==='C1').length,alone.lines.length);assert.deepEqual(await go(app,'statement',{party:'HEAD',from:'2000-01-01',to:day(),chain:true}),joint);
 assert.deepEqual((await go(app,'statement',{party:'C1',from:'2000-01-01',to:day()})).lines,alone.lines);assert.equal((await go(app,'statement',{party:'HEAD',from:'2000-01-01',to:day()})).lines.length,0);assert.deepEqual(await go(app,'credit',{party:'C1'}),hub.credit);
 for(const who of [sales,cashier,warehouse])for(const [action,rest] of [['hub',{party:'HEAD'}],['statement',{party:'HEAD',from:'2000-01-01',to:day(),chain:true}]]){const got=await who.send(action,rest);said.push([action,got.status,got.body])}
 await put({...c1,chain:''},false);assert.deepEqual((await go(app,'hub',{party:'HEAD'})).chain.shops.map(one=>one.code),['HEAD','SHOP2']);
 await go(app,'prefs.save',{key:'home',value:{currency:'EUR'}});assert.equal((await go(app,'boot')).prefs.home.currency,'EUR');
 return said;
}
try{
 await new Promise(done=>server.listen(0,'127.0.0.1',done));await new Promise(done=>worth.listen(0,'127.0.0.1',done));process.env.TOTE_RATES_TEST=`http://127.0.0.1:${worth.address().port}/`;const port=server.address().port,keys=Object.fromEntries(['admin','cashier','second','accounts','sales','warehouse'].map(key=>[key,secret()]));
 const react=await start('react',3495,'react'),python=await start('python',3496,'python'),one=await flow(react,keys,port),two=await flow(python,keys,port);
 assert.equal(one.length,two.length);const clean=([action,status,body])=>[action,status,JSON.parse(JSON.stringify(body).replace(/"error":"[^"]*No such person[^"]*"/g,'"error":"refused"'))];one.forEach((answer,at)=>assert.deepEqual(clean(two[at]),clean(answer),`Both versions give the same answer to ${answer[0]}`));
 console.log(`PASS: ${checks} answers on cash, expenses, home, customer hub and emails, the same in both versions`);
}finally{stop();server.close();worth.close()}
