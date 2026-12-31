// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Every region, category and brand has a colour of its own that nothing but a choice changes, the same in both versions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {accounts,company,secret,start,stop} from './servers.mjs';
const roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles,palette=JSON.parse(readFileSync(new URL('../lib/colors.json',import.meta.url),'utf8')),keys={admin:secret(),cashier:secret()};let checks=0;
/** Told apart from grey, and from the blue that means all sales together. */
const proper=color=>{assert.match(color,/^#[0-9a-f]{6}$/);const parts=[1,3,5].map(n=>parseInt(color.slice(n,n+2),16));assert.ok(Math.max(...parts)-Math.min(...parts)>=30,`${color} is grey`);assert.notEqual(color,'#257de0')};
assert.equal(new Set(palette).size,palette.length);palette.forEach(proper);
async function flow(app){
 const said=[],go=async(who,action,rest={},status=200)=>{const {status:got,body}=await who.send(action,rest);assert.equal(got,status,`${action} ${JSON.stringify(rest).slice(0,300)}: ${JSON.stringify(body).slice(0,300)}`);checks++;said.push([action,got,JSON.parse(JSON.stringify(body).replace(/"(time|now)":\d+/g,'"$1":0'))]);return body};
 const db=(work,write)=>{const open=new DatabaseSync(app.path,{readOnly:!write});try{return work(open)}finally{open.close()}};
 const colors=async(who=app)=>{const all=(await go(who,'boot')).colors;for(const group of Object.values(all)){const list=Object.values(group);assert.equal(new Set(list).size,list.length,'two have the same colour');list.forEach(proper)}return all};
 /** What was there keeps its colour. */
 const kept=(before,after,but=[])=>{for(const [dim,group] of Object.entries(before))for(const [key,color] of Object.entries(group))if(!but.includes(dim+':'+key))assert.equal(after[dim][key],color,`${dim} ${key} changed its colour`)};
 const save=(table,record,isNew=false,status)=>go(app,table+'.save',{record:{active:true,...(table==='brands'?{subBrands:[]}:table==='categories'?{group:'Grocery'}:{address:'',phone:''}),...record},isNew},status);
 await go(app,'setup',{company:company({...accounts,cashAccount:'A310'}),administrator:{name:'Admin',username:'admin',password:keys.admin},sites:[{code:'T1',name:'First',region:'North'},{code:'T2',name:'Second',region:'South'},{code:'T3',name:'Third',region:'North'}],categories:[{code:'FOOD',name:'Food',group:'Grocery'},{code:'SOAP',name:'Soap',group:'Non-Grocery'}]});
 let now=await colors(),was=now;assert.deepEqual([Object.keys(now.region).sort(),Object.keys(now.category).sort(),now.brand],[['North','South'],['FOOD','SOAP'],{}]);
 // One more takes a free colour, wherever its code sorts, and nobody else's changes
 for(const [table,dim,record] of [['brands','brand',{code:'MMM',name:'Middle'}],['brands','brand',{code:'AAA',name:'Ahead'}],['categories','category',{code:'AAA',name:'Ahead'}],['sites','region',{code:'A0',name:'Ahead',region:'Centre'}]]){const saved=(await save(table,record,true)).record;now=await colors();kept(was,now);assert.equal(now[dim][record.region||record.code],saved.color);was=now}
 // A new branch of a known region takes the region's
 assert.equal((await save('sites',{code:'T4',name:'Fourth',region:'South'},true)).record.color,was.region.South);kept(was,await colors());
 // Another name, no longer active, saved again without saying the colour
 await save('brands',{code:'MMM',name:'Renamed'});await save('categories',{code:'SOAP',name:'Soaps',group:'Non-Grocery',active:false});await save('sites',{code:'T4',name:'Fourth',region:'South',active:false});assert.deepEqual(await colors(),was);
 // A region that only gets another name keeps its colour; one branch that leaves for a new region gives it a new one
 await save('sites',{code:'A0',name:'Ahead',region:'Middle belt'});now=await colors();assert.equal(now.region['Middle belt'],was.region.Centre);assert.equal(now.region.Centre,undefined);delete was.region.Centre;kept(was,now);was=now;
 await save('sites',{code:'T3',name:'Third',region:'East'});now=await colors();kept(was,now);assert.ok(now.region.East);was=now;await save('sites',{code:'T3',name:'Third',region:'North'});assert.equal((await go(app,'sites.list')).sites.find(row=>row.code==='T3').color,was.region.North);delete was.region.East;assert.deepEqual(await colors(),was);
 // Chosen: a free one from the list, for all branches of a region at once
 const free=()=>palette.find(color=>!Object.values(was).some(group=>Object.values(group).includes(color)));
 for(const [table,dim,record] of [['brands','brand',{code:'AAA',name:'Ahead'}],['categories','category',{code:'FOOD',name:'Food'}],['sites','region',{code:'T1',name:'First',region:'North'}]]){const color=free(),key=record.region||record.code;await save(table,{...record,color:color.toUpperCase()});now=await colors();assert.equal(now[dim][key],color);kept(was,now,[dim+':'+key]);was=now;assert.equal((await save(table,{...record,color})).record.color,color)}
 assert.deepEqual([...new Set((await go(app,'sites.list')).sites.filter(row=>row.region==='North').map(row=>row.color))],[was.region.North]);
 // Not one that another has, nor one that is not in the list
 for(const color of [was.brand.MMM,'#8b8b8b','#257de0','red','#12',5])await save('brands',{code:'AAA',name:'Ahead',color},false,400);
 assert.match((await save('brands',{code:'AAA',name:'Ahead',color:was.brand.MMM},false,400)).error,/^Renamed already/);assert.match((await save('sites',{code:'T1',name:'First',region:'North',color:was.region.South},false,400)).error,/^South already/);await save('categories',{code:'NEW',name:'New',color:was.category.FOOD},true,400);assert.deepEqual(await colors(),was);
 // Someone else sees the same, of their own branches, and cannot change them
 await go(app,'users.save',{user:{username:'cashier',name:'Cashier',role:'Cashier',permissions:roles.Cashier||[],sites:['T1'],active:true,password:keys.cashier}});const other=app.other();await go(other,'signin',{username:'cashier',password:keys.cashier});now=await colors(other);assert.deepEqual(now,{region:{North:was.region.North},category:was.category,brand:was.brand});await go(other,'brands.save',{record:{code:'AAA',name:'Ahead',subBrands:[],active:true,color:free()},isNew:false},403);
 // More than the list has: each still gets its own
 for(let at=0;at<70;at++)await save('brands',{code:'Z'+String(at).padStart(3,'0'),name:'Brand '+at},true);now=await colors();kept(was,now);assert.equal(Object.keys(now.brand).length,72);was=now;
 // A database from before has no colours: they are filled in, and nothing else changes
 const rows=()=>db(open=>Object.fromEntries(['sites','categories','brands'].map(table=>[table,open.prepare(`SELECT code,payload FROM ${table} ORDER BY code`).all().map(row=>[row.code,JSON.parse(row.payload)])]))),bare=all=>Object.fromEntries(Object.entries(all).map(([table,list])=>[table,list.map(([code,{color:_,...rest}])=>[code,rest])])),full=rows();
 db(open=>{for(const [table,list] of Object.entries(bare(full)))for(const [code,row] of list)open.prepare(`UPDATE ${table} SET payload = ? WHERE code = ?`).run(JSON.stringify(row),code)},true);now=await colors();assert.deepEqual(bare(rows()),bare(full));assert.ok(Object.values(rows()).flat().every(([,row])=>row.color));assert.deepEqual(await colors(),now);assert.deepEqual([Object.keys(now.region).length,Object.keys(now.category).length,Object.keys(now.brand).length],[Object.keys(was.region).length,3,72]);
 // Two that were given the same by hand are told apart, and the first keeps it
 db(open=>open.prepare("UPDATE brands SET payload = json_set(payload,'$.color',?) WHERE code = 'MMM'").run(now.brand.AAA),true);was=now;now=await colors();kept(was,now,['brand:MMM']);
 return said;
}
try{const [react,python]=await Promise.all([start('react',3431,'colors-react').then(flow),start('python',3432,'colors-python').then(flow)]);assert.deepEqual(python,react);console.log(`PASS: ${checks} answers on the colours of regions, categories and brands, the same in both versions`)}finally{stop()}
