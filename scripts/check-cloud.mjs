// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Two running copies of Tote on one Postgres, as on the internet: they agree, share numbers without gaps or doubles, and lose nothing.
// Needs initdb and pg_ctl (PG_BIN, or Homebrew's postgresql@16). Everything is thrown away afterwards.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {company,secret,start,stop} from './servers.mjs';
const bin=process.env.PG_BIN||'/opt/homebrew/opt/postgresql@16/bin',folder=mkdtempSync(join(tmpdir(),'tote-pg-')),data=join(folder,'data'),env={...process.env,LC_ALL:'C'},DATABASE_URL=`postgres://postgres@127.0.0.1:3493/postgres`;
const go=async(who,action,rest={},status=200)=>{const got=await who.send(action,rest);assert.equal(got.status,status,`${action}: ${JSON.stringify(got.body)}`);return got.body};
try{
 const alone=await start('react',3492,'alone'),password=secret();await go(alone,'setup',{company:company(),administrator:{name:'Admin',username:'admin',password}});
 await go(alone,'customers.save',{record:{code:'C1',name:'Customer',active:true},isNew:true});await go(alone,'products.save',{record:{code:'P1',name:'Product',unit:'PCS',price:'10',stock:false,active:true,category:'',brand:''},isNew:true}).catch(()=>{});
 execFileSync(join(bin,'initdb'),['-D',data,'-U','postgres','-A','trust'],{env,stdio:'ignore'});execFileSync(join(bin,'pg_ctl'),['-D',data,'-w','-o',`-p 3493 -k ${folder} -c listen_addresses=127.0.0.1`,'start'],{env,stdio:'ignore'});
 process.env.DATABASE_URL=DATABASE_URL;process.env.TOTE_CLOUD='1';process.env.TOTE_ZONE='Africa/Lagos';
 const empty=await start('react',3494,'empty');assert.equal((await empty.send('boot')).status,500,'Not filled: never a new company');
 const fill=()=>spawnSync(process.execPath,['scripts/cloud.mjs','fill',alone.path],{encoding:'utf8',env:process.env});assert.equal(fill().status,0);assert.notEqual(fill().status,0,'Filled once only');
 // From here on Tote has the account it has on a server: enough for all that follows, and nothing more
 execFileSync(join(bin,'psql'),['-q','-v','password=not-asked-for-here','-f','server/app-role.sql',DATABASE_URL],{env,stdio:['ignore','ignore','inherit']});
 const own=DATABASE_URL.replace('//postgres@','//tote_app@'),{default:pg}=await import('pg'),app=new pg.Client({connectionString:own});await app.connect();
 for(const no of ['DELETE FROM tote_pages','DELETE FROM tote_state','TRUNCATE tote_pages','DROP TABLE tote_copies','SELECT data FROM tote_copies','DELETE FROM tote_copies',"UPDATE tote_copies SET name = 'x'",'INSERT INTO tote_state VALUES (1, 1, 1)','CREATE TABLE more (n int)','CREATE TEMP TABLE more (n int)','CREATE SCHEMA more','CREATE ROLE more','CREATE DATABASE more','ALTER ROLE tote_app SUPERUSER','SET ROLE postgres','SELECT rolpassword FROM pg_authid',"COPY tote_state TO PROGRAM 'true'","SELECT pg_read_file('/etc/hosts')"])await assert.rejects(app.query(no),error=>['42501','28000'].includes(error.code),no);
 await app.end();process.env.DATABASE_URL=own;
 const one=await start('react',3490,'one'),two=await start('react',3491,'two');for(const at of [one,two,empty]){const {state}=await go(at,'boot');assert.equal(state,'signin')}
 await go(one,'signin',{username:'admin',password});two.cookie=one.cookie;assert.equal((await go(two,'boot')).user.username,'admin','Signed in at both');
 const save=(at,n)=>go(at,'customers.save',{record:{code:`N${n}`,name:`Customer ${n}`,active:true},isNew:true}),was=Date.now();
 await Promise.all(Array.from({length:60},(_,n)=>save(n%2?one:two,n)));console.log(`60 saves at once: ${Date.now()-was} ms`);
 for(const at of [one,two])assert.equal((await go(at,'customers.list')).customers.length,61);
 await go(two,'customers.save',{record:{code:'N1',name:'Again',active:true},isNew:true},400);assert.equal((await go(one,'customers.list')).customers.find(row=>row.code==='N1').name,'Customer 1');
 // A link made at one is used at the other, once the user exists
 const {user}=await go(one,'users.save',{user:{username:'sales',name:'Sales',role:'Sales',permissions:['customers.view'],sites:['T1'],active:true,password:secret()}}),id=user?.id??(await go(two,'users.list')).users.find(row=>row.username==='sales').id;
 const {token}=await go(one,'links.make',{user:id,days:3}),guest=two.other();await go(guest,'signin.link',{link:token});assert.equal((await go(one.other(guest.cookie),'boot')).user.username,'sales');
 // Clearing keeps its copy in Postgres
 await go(two,'clear',{what:'documents',name:'Test company',password});
 process.env.DATABASE_URL=DATABASE_URL;const file=join(folder,'saved.sqlite');assert.equal(spawnSync(process.execPath,['scripts/cloud.mjs','save',file],{env:process.env}).status,0);const saved=new DatabaseSync(file,{readOnly:true});assert.equal(saved.prepare('SELECT count(*) AS n FROM customers').get().n,61);assert.equal(saved.prepare('PRAGMA integrity_check').get().integrity_check,'ok');saved.close();
 const db=new pg.Client({connectionString:DATABASE_URL});await db.connect();assert.equal((await db.query('SELECT count(*) AS n FROM tote_copies')).rows[0].n,'1');await db.end();
 console.log('PASS: two copies of Tote on one Postgres agree, and nothing is lost');
}finally{stop();if(existsSync(data))spawnSync(join(bin,'pg_ctl'),['-D',data,'-m','immediate','stop'],{env,stdio:'ignore'});rmSync(folder,{recursive:true,force:true})}
