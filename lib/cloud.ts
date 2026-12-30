// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Tote where nothing stays on the disk. The database keeps its own form, a file; its pages are kept in Postgres. A request takes the
// pages that changed since the last one here, does its work, and saves the pages it changed, all under one lock. On a computer of
// one's own (no TOTE_CLOUD) none of this runs.
import {mkdirSync,existsSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import type {Pool,PoolClient} from 'pg';
import {databasePath} from './store';
import {CLOUD} from './watch';

const PAGE=4096;
if(CLOUD&&process.env.TOTE_ZONE)process.env.TZ=process.env.TOTE_ZONE; // Days begin and end where the company is
let pool:Pool|undefined,held=Buffer.alloc(0),version=0,turn:Promise<unknown>=Promise.resolve();
async function connect():Promise<PoolClient>{
 if(!pool){const {Pool}=await import('pg');pool=new Pool({connectionString:process.env.DATABASE_URL,max:1,idleTimeoutMillis:5000,connectionTimeoutMillis:10000})}
 return pool.connect();
}
async function carry<T>(work:()=>T):Promise<T>{
 const path=databasePath(),db=await connect();let broken=false;
 try{
  await db.query("BEGIN; SET LOCAL lock_timeout = '20s'");
  const state=(await db.query('SELECT version, pages FROM tote_state WHERE id = 1 FOR UPDATE')).rows[0];
  if(!state)throw new Error('The database was not filled: npm run cloud:fill'); // Never an empty Tote that a stranger could set up
  const now=Number(state.version),size=Number(state.pages)*PAGE;
  if(now!==version||!existsSync(path)){
   const from=existsSync(path)&&version<now?version:0,next=Buffer.alloc(size);if(from)held.copy(next,0,0,Math.min(held.length,size));
   for(const {no,data} of (await db.query('SELECT no, data FROM tote_pages WHERE version > $1 AND no < $2',[from,state.pages])).rows)(data as Buffer).copy(next,Number(no)*PAGE);
   mkdirSync(dirname(path),{recursive:true,mode:0o700});rmSync(path+'-journal',{force:true});writeFileSync(path,next,{mode:0o600});held=next;version=now;
  }
  const result=work(),after=readFileSync(path),changed:number[]=[];
  for(let at=0;at<after.length;at+=PAGE)if(at+PAGE>held.length||after.compare(held,at,at+PAGE,at,at+PAGE)!==0)changed.push(at/PAGE);
  if(changed.length||after.length!==held.length){
   await db.query('INSERT INTO tote_pages (no, version, data) SELECT * FROM unnest($1::int[], $2::bigint[], $3::bytea[]) ON CONFLICT (no) DO UPDATE SET version = excluded.version, data = excluded.data',[changed,changed.map(()=>now+1),changed.map(no=>after.subarray(no*PAGE,(no+1)*PAGE))]);
   await db.query('UPDATE tote_state SET version = $1, pages = $2 WHERE id = 1',[now+1,after.length/PAGE]);
  }
  // The copies made before clearing go with it
  const copies=join(dirname(path),'backups');if(existsSync(copies))for(const name of readdirSync(copies)){await db.query('INSERT INTO tote_copies (name, data) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',[name,readFileSync(join(copies,name))])}
  await db.query('COMMIT');held=after;if(changed.length||after.length!==size)version=now+1;rmSync(copies,{recursive:true,force:true});
  return result;
 }catch(error){broken=true;version=0;held=Buffer.alloc(0);rmSync(path,{force:true});throw error}finally{db.release(broken)} // What was not saved is not kept here either
}
/** Carries out work on the database: at once here, or one after the other with the pages from Postgres. */
export function kept<T>(work:()=>T):Promise<T>{
 if(!CLOUD)return new Promise(done=>done(work()));
 const mine=turn.then(()=>carry(work));turn=mine.catch(()=>{});return mine;
}
