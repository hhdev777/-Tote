// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The database of Tote on the internet, in Postgres (DATABASE_URL). See "On the internet" in the README.
//   npm run cloud:fill -- <file.sqlite>     puts a company there for the first time; refuses if one is there
//   npm run cloud:save -- <file.sqlite>     brings a copy of it to this computer
import {randomBytes} from 'node:crypto';
import {existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import pg from 'pg';
const [what,file]=process.argv.slice(2),PAGE=4096,url=process.env.DATABASE_URL;
if(!['fill','save'].includes(what)||!file||!url){console.error('Say: DATABASE_URL=… node scripts/cloud.mjs <fill or save> <file.sqlite>');process.exit(1)}
const db=new pg.Client({connectionString:url});await db.connect();
try{
 if(what==='save'){
  if(existsSync(file))throw new Error('That file exists already');
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const {pages}=(await db.query('SELECT pages FROM tote_state WHERE id = 1')).rows[0],all=Buffer.alloc(Number(pages)*PAGE);
  for(const {no,data} of (await db.query('SELECT no, data FROM tote_pages WHERE no < $1',[pages])).rows)data.copy(all,no*PAGE);
  writeFileSync(file,all,{mode:0o600});const made=new DatabaseSync(file,{readOnly:true});console.log(`Saved, ${made.prepare('PRAGMA integrity_check').get().integrity_check}`);made.close();
 }else{
  // A copy without who is signed in, the links and the log of this computer
  const copy=join(tmpdir(),`tote-${randomBytes(6).toString('hex')}.sqlite`),from=new DatabaseSync(file,{readOnly:true});from.prepare('VACUUM INTO ?').run(copy);from.close();
  try{
   const made=new DatabaseSync(copy);for(const table of ['sessions','links','failures','visits','acts','signs','mine','devices','outbox','pushkey','notices'].filter(name=>made.prepare("SELECT name FROM sqlite_master WHERE name = ?").get(name)))made.exec(`DELETE FROM ${table}`);made.exec('PRAGMA journal_mode=DELETE; VACUUM');
   const {page_size}=made.prepare('PRAGMA page_size').get(),{integrity_check}=made.prepare('PRAGMA integrity_check').get();made.close();if(page_size!==PAGE||integrity_check!=='ok')throw new Error('That database cannot be used');
   const all=readFileSync(copy),pages=all.length/PAGE;
   await db.query('BEGIN; CREATE TABLE IF NOT EXISTS tote_state (id int PRIMARY KEY CHECK (id = 1), version bigint NOT NULL, pages int NOT NULL); CREATE TABLE IF NOT EXISTS tote_pages (no int PRIMARY KEY, version bigint NOT NULL, data bytea NOT NULL); CREATE TABLE IF NOT EXISTS tote_copies (name text PRIMARY KEY, made timestamptz NOT NULL DEFAULT now(), data bytea NOT NULL)');
   if((await db.query('SELECT 1 FROM tote_state')).rowCount)throw new Error('A company is there already. Nothing was changed.');
   for(let at=0;at<pages;at+=200){const some=Array.from({length:Math.min(200,pages-at)},(_,n)=>at+n);await db.query('INSERT INTO tote_pages (no, version, data) SELECT no, 1, data FROM unnest($1::int[], $2::bytea[]) AS t(no, data)',[some,some.map(no=>all.subarray(no*PAGE,(no+1)*PAGE))])}
   await db.query('INSERT INTO tote_state VALUES (1, 1, $1)',[pages]);await db.query('COMMIT');console.log(`Filled: ${pages} pages`);
  }finally{rmSync(copy,{force:true})}
 }
}finally{await db.end()}
