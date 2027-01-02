// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Bank receipts over several orders and bank payments of credit memos, the same in both versions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accounts,company,secret,start,stop} from './servers.mjs';
const roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles,keys={admin:secret(),cashier:secret(),sales:secret()};let checks=0;
async function flow(app){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action} ${JSON.stringify(rest)}: ${JSON.stringify(body)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(time|now)":\d+/g,'"$1":0'))]);return body};
 const day=(n=0)=>new Date(Date.now()+n*864e5).toLocaleDateString('sv-SE'),create=(kind,rest,status)=>go(app,'create',{kind,...rest},status).then(body=>body.document);
 await go(app,'setup',{company:company({...accounts,cashAccount:'A310'}),administrator:{name:'Admin',username:'admin',password:keys.admin},sites:[{code:'T1',name:'First'},{code:'T2',name:'Second'}],categories:[{code:'FOOD',name:'Food',group:'Grocery'}]});
 const people={};for(const [name,role] of [['cashier','Cashier'],['sales','Sales']]){await go(app,'users.save',{user:{username:name,name,role,permissions:roles[role],sites:['T1'],active:true,password:keys[name]}});people[name]=app.other();await go(people[name],'signin',{username:name,password:keys[name]})}
 for(const code of ['C1','C2','C3'])await go(app,'customers.save',{record:{code,name:'Customer '+code,phone:'08000000000',active:true,limit:'900000000'},isNew:true});
 await go(app,'products.save',{record:{code:'P1',name:'Rice',category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true},isNew:true});await create('stockin',{description:'Start',site:'T1',lines:[{product:'P1',quantity:'100'}]});await create('stockin',{description:'Start',site:'T2',lines:[{product:'P1',quantity:'100'}]});
 const order=(party='C1',site='T1')=>create('order',{party,site,category:'Normal',lines:[{product:'P1',quantity:'2',grossPrice:'100'}]}),bill=async made=>{const moved=await create('delivery',{order:made.number,lines:[{line:1,quantity:'2'}]});await go(app,'validate',{number:moved.number});const made2=await create('invoice',{move:moved.number});await go(app,'post',{kind:'invoice',number:made2.number});return {...made2,moved:moved.number}};
 const a=await order(),b=await order(),c=await order(),far=await order('C1','T2'),other=await order('C2'),ia=await bill(a);await bill(b);
 const take=(lines,more={},status=200,who=app)=>go(who,'bank.make',{way:'in',method:'Bank transfer',lines,...more},status),line=(one,amount)=>({number:one.number,amount});
 // What is open: only of the branches one works in, what is due first at the top
 let open=await go(app,'bank.open',{way:'in'});assert.deepEqual(open.parties.map(one=>one.code),['C1','C2']);assert.equal(open.lines.filter(one=>one.party==='C1').length,4);assert.deepEqual(open.lines.find(one=>one.number===a.number).bills,[ia.number]);assert.ok(open.lines.findIndex(one=>one.number===c.number)>open.lines.findIndex(one=>one.number===b.number));
 assert.equal((await go(people.cashier,'bank.open',{way:'in',party:'C1'})).lines.length,3);await go(app,'bank.open',{way:'up'},400);await go(app,'bank.list',{},400);await go(people.sales,'bank.make',{way:'in',lines:[line(a,'1')]},people.sales&&roles.Sales.includes('payments.create')?200:403);
 for(const lines of [[],null,[line(a,'0')],[line(a,'-1')],[line(a,'200.01')],[line(a,'1'),line(a,'1')],[line(a,'1'),line(far,'1')],[line(a,'1'),line(other,'1')],[{number:'NONE',amount:'1'}],[{}],[line(a,'x')]])await take(lines,{},400);
 await take([line(a,'1')],{method:'Shells'},400);await take([line(a,'1')],{method:'Cash'},400);
 // Nothing is kept of an entry whose second line is wrong
 await take([line(a,'10'),line(b,'900')],{},400);assert.equal((await go(app,'documents.list',{kind:'payment'})).total,0);
 const one=await take([line(a,'200'),line(b,'50.5')],{reference:'TRF 9',description:'June',date:day()},200,people.cashier),got=await go(app,'bank.get',{way:'in',number:one.number});
 assert.equal(got.entry.amount,'250.5000');assert.deepEqual([got.entry.posted,got.entry.reference,got.entry.description,got.lines.map(row=>row.order),got.lines[0].bills],[false,'TRF 9','June',[a.number,b.number],[ia.number]]);
 await go(app,'bank.get',{way:'out',number:one.number},404);await go(app,'bank.get',{way:'in'},404);assert.equal((await go(app,'bank.list',{way:'in'})).entries.length,1);assert.equal((await go(app,'bank.list',{way:'in',sites:['T2']})).entries.length,0);
 assert.equal((await go(app,'documents.get',{kind:'order',number:b.number})).document.paid,'50.5000');open=await go(app,'bank.open',{way:'in',party:'C1'});assert.ok(!open.lines.some(row=>row.number===a.number));assert.equal(open.lines.find(row=>row.number===b.number).left,'149.5000');
 // It is posted and deleted whole
 for(const action of ['post','delete'])await go(app,action,{kind:'payment',number:got.lines[1].number},400);await go(people.cashier,'bank.post',{way:'in',number:one.number},403);await go(app,'bank.post',{way:'in',number:one.number});await go(app,'bank.post',{way:'in',number:one.number},400);await go(app,'bank.delete',{way:'in',number:one.number},400);
 const books=async()=>Object.fromEntries((await go(app,'balances')).balances.map(row=>[row.account,row.closing]));assert.deepEqual((({A100,A300})=>[A100,A300])(await books()),['149.5000','250.5000']);assert.ok((await go(app,'bank.get',{way:'in',number:one.number})).entry.posted);
 const wrong=await take([line(c,'5'),line(b,'5')]);await go(app,'bank.delete',{way:'in',number:wrong.number});assert.equal((await go(app,'documents.get',{kind:'order',number:c.number})).document.paid,'0.0000');
 // A bank payment: only for a credit memo whose order was paid too much, up to what is left of both
 assert.equal((await go(app,'bank.open',{way:'out'})).lines.length,0);const back=await create('return',{move:ia.moved,lines:[{line:1,quantity:'1',reason:'Broken'}]}),memo=await create('credit',{back:back.number});await go(app,'post',{kind:'credit',number:memo.number});
 open=await go(app,'bank.open',{way:'out'});assert.deepEqual(open.lines.map(row=>[row.number,row.left,row.bills]),[[memo.number,'100.0000',[ia.number]]]);
 const give=(amount,more={},status=200)=>go(app,'bank.make',{way:'out',method:'Bank transfer',lines:[{number:memo.number,amount}],...more},status);await give('100.01',{},400);await give('1',{method:'Cash'},400);
 const paid=await give('60',{description:'Refund'});assert.equal((await go(app,'bank.open',{way:'out'})).lines[0].left,'40.0000');await give('41',{},400);const rest=await give('40');assert.equal((await go(app,'bank.open',{way:'out'})).lines.length,0);
 const slip=await go(app,'bank.get',{way:'out',number:paid.number});assert.deepEqual([slip.entry.refund,slip.lines[0].from,slip.lines[0].type],[true,memo.number,'Credit memo']);await go(app,'bank.post',{way:'out',number:paid.number});assert.equal((await books()).A300,'190.5000');await go(app,'bank.delete',{way:'out',number:rest.number});assert.equal((await go(app,'bank.open',{way:'out'})).lines[0].left,'40.0000');
 return said;
}
try{const [react,python]=await Promise.all([start('react',3411,'bank-react').then(flow),start('python',3412,'bank-python').then(flow)]);assert.deepEqual(python,react);console.log(`PASS: ${checks} answers on bank receipts and payments, the same in both versions`)}finally{stop()}
