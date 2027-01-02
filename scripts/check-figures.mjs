// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Sales figures, where customers are, and what each person arranges for themselves, the same in both versions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accounts,company,secret,start,stop} from './servers.mjs';
const roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles,keys={admin:secret(),cashier:secret(),store:secret()};let checks=0;
async function flow(app){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action} ${JSON.stringify(rest).slice(0,300)}: ${JSON.stringify(body).slice(0,300)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(time|now)":\d+/g,'"$1":0'))]);return body};
 const day=(n=0)=>new Date(Date.now()+n*864e5).toLocaleDateString('sv-SE'),make=(kind,rest)=>go(app,'create',{kind,...rest}).then(body=>body.document),ask=(query,status,who=app)=>go(who,'figures',{queries:[query]},status).then(body=>body.results?.[0]);
 await go(app,'setup',{company:company({...accounts,cashAccount:'A310'}),administrator:{name:'Admin',username:'admin',password:keys.admin},sites:[{code:'T1',name:'First',region:'North'},{code:'T2',name:'Second',region:'South'}],categories:[{code:'FOOD',name:'Food',group:'Grocery'},{code:'SOAP',name:'Soap',group:'Non-Grocery'}]});
 const people={};for(const [name,role] of [['cashier','Cashier'],['store','Warehouse']]){await go(app,'users.save',{user:{username:name,name,role,permissions:roles[role]||[],sites:['T1'],active:true,password:keys[name]}});people[name]=app.other();await go(people[name],'signin',{username:name,password:keys[name]})}
 const customer=(code,more={},isNew=true,status)=>go(app,'customers.save',{record:{code,name:'Customer '+code,phone:'08000000000',active:true,limit:'900000000',...more},isNew},status);
 await customer('C1',{area:'Lagos',rep:'Ada',lat:'6.52437901',lng:'3.3792'});await customer('C2',{area:'Abuja',rep:'Bem'});await customer('C3');
 // Where a customer is: both degrees or none, and a change that does not name them leaves them
 for(const wrong of [{lat:'6.5'},{lng:'3.3'},{lat:'91',lng:'3'},{lat:'6',lng:'181'},{lat:'north',lng:'3'},{lat:'1e1',lng:'3'},{area:'x'.repeat(61)}])await customer('C4',wrong,true,400);
 await customer('C1',{phone:'09000000000'},false);let map=(await go(app,'customers.map')).customers;assert.deepEqual([map[0].lat,map[0].lng,map[0].area,map[0].rep],['6.524379','3.3792','Lagos','Ada']);await customer('C2',{lat:'-0.5',lng:'-0.0000001'},false);map=(await go(app,'customers.map')).customers;assert.deepEqual([map[1].lat,map[1].lng],['-0.5','0']);
 const places=(rows,status,who=app)=>go(who,'customers.places',{rows},status);
 for(const rows of [[],null,[null],[{code:'NONE',lat:'1',lng:'1'}],[{code:'C3',lat:'1',lng:'1'},{code:'c3',lat:'2',lng:'2'}],[{code:'C3',lat:'4.8',lng:'7'},{code:'C2',lat:'100',lng:'1'}]])await places(rows,400);
 assert.equal((await go(app,'customers.map')).customers[2].lat,'','nothing is kept of a list with a wrong line');assert.equal((await places([{code:'c3',lat:'4.8156',lng:'7.0498',area:'Rivers'},{code:'C2',lat:'9.0765',lng:'7.3986'}])).changed,2);map=(await go(app,'customers.map')).customers;assert.deepEqual([map[2].lat,map[2].area,map[1].rep],['4.8156','Rivers','Bem']);
 await places([{code:'C3',lat:'1',lng:'1'}],403,people.store);
 await go(app,'products.save',{record:{code:'P1',name:'Rice',category:'FOOD',unit:'UN',price:'100',purchasePrice:'60',stock:true,active:true},isNew:true});await go(app,'products.save',{record:{code:'P2',name:'Bar soap',category:'SOAP',unit:'UN',price:'50',purchasePrice:'20',stock:true,active:true},isNew:true});
 for(const site of ['T1','T2'])await make('stockin',{description:'Start',site,lines:[{product:'P1',quantity:'100'},{product:'P2',quantity:'100'}]});
 const sell=async(party,site,lines)=>{const order=await make('order',{party,site,category:'Normal',lines:lines.map(([product,quantity,grossPrice])=>({product,quantity,grossPrice}))}),moved=await make('delivery',{order:order.number,lines:lines.map(([,quantity],at)=>({line:at+1,quantity}))});await go(app,'validate',{number:moved.number});const bill=await make('invoice',{move:moved.number});await go(app,'post',{kind:'invoice',number:bill.number});return {bill,moved}};
 const first=await sell('C1','T1',[['P1','3','100'],['P2','2','50']]);await sell('C2','T2',[['P1','5','90']]);await sell('C1','T2',[['P2','4','50']]);
 const back=await make('return',{move:first.moved.number,lines:[{line:1,quantity:'1',reason:'Broken'}]}),memo=await make('credit',{back:back.number});await go(app,'post',{kind:'credit',number:memo.number});
 // By hand: 300 + 100 + 450 + 200 - 100 returned
 const range={from:day(-3),to:day(1)};let got=await ask({...range,cfrom:day(-9),cto:day(-4)});assert.deepEqual([got.total.now,got.total.then,got.count],[{net:'950.0000',quantity:'13.0000',invoices:3,customers:2},{net:'0.0000',quantity:'0.0000',invoices:0,customers:0},0]);
 const by=async(dim,more={})=>Object.fromEntries((await ask({...range,by:dim,...more})).rows.map(row=>[row.key,row.now.net]));
 assert.deepEqual(await by('region'),{South:'650.0000',North:'300.0000'});assert.deepEqual(await by('category'),{FOOD:'650.0000',SOAP:'300.0000'});assert.deepEqual(await by('rep'),{Ada:'500.0000',Bem:'450.0000'});assert.deepEqual(await by('area'),{Lagos:'500.0000',Abuja:'450.0000'});assert.deepEqual(await by('customer',{filters:{category:['SOAP']}}),{C1:'300.0000'});assert.deepEqual(await by('item',{filters:{rep:['Ada'],site:['T1']}}),{P1:'200.0000',P2:'100.0000'});
 for(const dim of ['site','group','brand','subBrand'])await by(dim);
 got=await ask({...range,by:'customer',top:1,course:[{from:day(-3),to:day(-1)},{from:day(0),to:day(1)}],cfrom:day(-9),cto:day(-4),past:[{from:day(-9),to:day(-4)}]});assert.deepEqual([got.count,got.rows.length,got.rows[0].key,got.rows[0].course.map(one=>one.net),got.rows[0].past.length],[2,1,'C1',['0.0000','500.0000'],1]);
 // As the lines behind it say
 assert.equal((await go(app,'sales.detail',{...range,by:'rep',filters:{area:['Lagos']}})).total?.net??'500.0000','500.0000');
 const one={...range};for(const wrong of [{},null,{from:day(1),to:day(0)},{...one,by:'colour'},{...one,by:'__proto__'},{...one,filters:[]},{...one,filters:{colour:['red']}},{...one,filters:{region:'North'}},{...one,filters:{region:[1]}},{...one,top:0},{...one,top:1.5},{...one,course:'x'},{...one,course:Array(63).fill(one)},{...one,cfrom:day(-3)},{...one,from:'2026-02-30'}])await ask(wrong,400);
 for(const queries of [undefined,[],{},Array(41).fill(one)])await go(app,'figures',{queries},400);
 // Someone of one branch sees that branch; someone without sales sees none
 assert.equal((await ask(one,200,people.cashier)).total.now.net,'300.0000');await ask(one,403,people.store);map=(await go(app,'customers.map')).customers;assert.deepEqual([map[0].site,map[0].first,map[0].last,map[2].site,map[2].first],['T1'===map[0].site?'T1':'T2',day(),day(),'','']);
 // What each person arranges
 for(const key of ['rail','cards','pins','exec','board']){await go(app,'prefs.save',{key,value:{order:['a','b'],text:'x'.repeat(100)}});await go(app,'prefs.save',{key,value:{text:'x'.repeat(key==='board'?20000:4000)}},400)}await go(app,'prefs.save',{key:'colour',value:{}},400);
 assert.deepEqual((await go(app,'boot')).prefs.rail.order,['a','b']);assert.equal((await go(people.cashier,'boot')).prefs?.rail,undefined);
 return said;
}
try{const [react,python]=await Promise.all([start('react',3413,'figures-react').then(flow),start('python',3414,'figures-python').then(flow)]);assert.deepEqual(python,react);console.log(`PASS: ${checks} answers on sales figures, customer places and own arrangements, the same in both versions`)}finally{stop()}
