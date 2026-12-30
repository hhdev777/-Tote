// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Sends the emails that wait in the database, in the background. port/mail.py does the same in Python: change both together.
import {randomUUID} from 'node:crypto';
import {connect as plain,type Socket} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {connect as secure} from 'node:tls';
import {databasePath} from './store';

type Json=Record<string,any>;
const TRIES=3,STUCK=300,AT_ONCE=20,WAIT=20000;
const seconds=()=>Math.floor(Date.now()/1000),fail=(message:string):never=>{throw new Error(message)};

/** Takes the emails that wait, so that no other program sends them too, and sends them one after the other. */
export async function deliver(){
 const db=new DatabaseSync(databasePath());
 try{
  db.exec('PRAGMA busy_timeout=10000; BEGIN IMMEDIATE');let company:Json,rows:Json[]=[];
  try{
   company=JSON.parse((db.prepare('SELECT payload FROM company').get() as Json).payload);
   if(company.mail?.on)rows=db.prepare("SELECT * FROM mails WHERE state = 'Waiting' OR state = 'Sending' AND changed < ? ORDER BY id LIMIT ?").all(seconds()-STUCK,AT_ONCE) as Json[];
   for(const row of rows)db.prepare("UPDATE mails SET state = 'Sending', changed = ? WHERE id = ?").run(seconds(),row.id);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error}
  for(const row of rows){
   let state='Sent',error='';
   try{await send(company.mail,company.name,row)}catch(problem){state=row.tries+1<TRIES?'Waiting':'Failed';error=((problem as Error).message||'The mail server did not answer').replace(/\s+/g,' ').trim().slice(0,300)} // Whatever went wrong is shown on the list of emails
   db.prepare('UPDATE mails SET state = ?, tries = tries + 1, changed = ?, error = ? WHERE id = ?').run(state,seconds(),error,row.id);
  }
 }finally{db.close()}
}
/** One conversation with the mail server (SMTP, RFC 5321). */
async function send(set:Json,name:string,row:Json){
 const local=['127.0.0.1','localhost'].includes(set.host),password=process.env.TOTE_MAIL_PASSWORD||'';
 if(set.user&&!password)fail('TOTE_MAIL_PASSWORD is not set');if(set.user&&set.security==='None'&&!local)fail('The password is not sent over a connection that is not secured');
 let socket:Socket=set.security==='TLS'?secure({host:set.host,port:set.port,servername:set.host}):plain({host:set.host,port:set.port}),heard='',broken:Error|null=null,wake=()=>{};
 const listen=()=>{socket.setTimeout(WAIT,()=>socket.destroy(new Error('The mail server did not answer')));socket.on('data',part=>{heard+=part.toString('utf8');wake()});socket.on('error',error=>{broken=error;wake()});socket.on('close',()=>{broken??=new Error('The mail server closed the connection');wake()})};
 const answer=async(wanted:string)=>{for(;;){const found=/^(?:\d{3}-.*\r?\n)*(\d{3})(?: .*)?\r?\n/.exec(heard);if(found){heard=heard.slice(found[0].length);if(!wanted.split(' ').includes(found[1]))fail(found[0].trim());return found[0]}if(broken)throw broken;await new Promise<void>(done=>{wake=done})}};
 const say=(line:string,wanted='250')=>{socket.write(line+'\r\n');return answer(wanted)};
 listen();
 try{
  await answer('220');let offers=await say('EHLO tote.local');
  if(set.security==='STARTTLS'){
   await say('STARTTLS','220');socket.removeAllListeners('data');socket.removeAllListeners('close');const under=socket;socket=secure({socket:under,servername:set.host});listen();offers=await say('EHLO tote.local');
  }
  if(set.user){
   if(/AUTH[ =].*PLAIN/i.test(offers))await say('AUTH PLAIN '+Buffer.from(`\0${set.user}\0${password}`).toString('base64'),'235');
   else{await say('AUTH LOGIN','334');await say(Buffer.from(set.user).toString('base64'),'334');await say(Buffer.from(password).toString('base64'),'235')}
  }
  await say(`MAIL FROM:<${set.from}>`);await say(`RCPT TO:<${row.recipient}>`,'250 251');await say('DATA','354');
  const clean=(value:string)=>value.replace(/\s+/g,' ').trim(),subject=clean(row.subject),shown=/^[A-Za-z0-9 ]+$/.test(name)?`${name} <${set.from}>`:set.from;
  await say([`From: ${shown}`,`To: ${row.recipient}`,`Subject: ${/^[\x20-\x7e]{1,150}$/.test(subject)?subject:words(subject)}`,`Date: ${new Date(row.time*1000).toUTCString().replace('GMT','+0000')}`,`Message-ID: <${randomUUID()}@${set.from.split('@')[1]}>`,
   'MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',...(Buffer.from(row.body).toString('base64').match(/.{1,76}/g)||[]),'.'].join('\r\n'));
  await say('QUIT','221').catch(()=>{});
 }finally{socket.destroy()}
}
/** A subject with other letters, in pieces short enough for one line each. */
function words(value:string):string{
 const found:string[]=[];let part='';for(const letter of value){if(Buffer.byteLength(part+letter)>42){found.push(part);part=''}part+=letter}
 return [...found,part].map(one=>`=?UTF-8?B?${Buffer.from(one).toString('base64')}?=`).join('\r\n ');
}
