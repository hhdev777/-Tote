// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
import {kept} from '../../lib/cloud';
import {after} from 'next/server';
import {leave} from '../../lib/push';
import {worth} from '../../lib/rates';
import {callerOf,COOKIE,isHere} from '../../lib/watch';
import {outside,Store,REMEMBER_SECONDS} from '../../lib/store';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const LIMIT=1024*1024;
const SESSION=new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})(?:;|$)`);
/** What may leave an email to send. */
const MAILS=['post','mails.retry','mails.test'];
const answer=(status:number,body:object,headers:[string,string][]=[])=>Response.json(body,{status,headers:[['Cache-Control','no-store'],['X-Tote-Build',process.env.BUILD||''],...headers]});

/** The only address the pages talk to. port/web.py answers the same way. */
export async function POST(request:Request){
 // Only this computer and the address it is shared at, and only this app's own pages.
 const host=request.headers.get('host')||'',origin=request.headers.get('origin'),here=isHere(host),caller=callerOf(request.headers,here);
 if(origin!==(here?`http://${host}`:outside())||origin!==`${here?'http':'https'}://${host}`){await kept(()=>new Store().strange(caller,origin?'Called from another site':"Read without the app's pages",origin||caller.agent));return answer(403,{error:'Request not allowed'})}
 if(request.headers.get('content-type')!=='application/json')return answer(403,{error:'Request not allowed'});
 if(Number(request.headers.get('content-length')||0)>LIMIT)return answer(413,{error:'Request is too large'});
 let given:unknown;
 try{const text=await request.text();if(text.length>LIMIT)return answer(413,{error:'Request is too large'});given=JSON.parse(text)}catch{return answer(400,{error:'Request is not valid'})}
 const token=SESSION.exec(request.headers.get('cookie')||'')?.[1]||'';
 try{
  // Without Remember me the cookie goes when the browser closes, and the session ends after 12 hours in any case.
  const reply=await kept(()=>new Store().handle(given,token,caller));
  if(reply.status===200&&(given as {action?:unknown}).action==='rates.look')return answer(...await worth(reply.body));
  if(reply.status===200&&(reply.leaves||MAILS.includes(String((given as {action?:unknown}).action))))after(leave); // The answer does not wait for the mail server, nor for the phones
  const cookies:[string,string][]=[];if(reply.ownKey)cookies.push(['Set-Cookie',`${COOKIE}_own=${reply.ownKey}; Path=/; HttpOnly; SameSite=Strict${here?'':'; Secure'}; Max-Age=34560000`]); // 400 days, the longest a browser keeps one
  if(reply.token!==undefined)cookies.push(['Set-Cookie',`${COOKIE}=${reply.token}; Path=/; HttpOnly; SameSite=Strict${here?'':'; Secure'}${reply.token?(given as {remember?:unknown}).remember===true?`; Max-Age=${REMEMBER_SECONDS}`:'':'; Max-Age=0'}`]);
  return answer(reply.status,reply.body,cookies);
 }catch(error){console.error(error);return answer(500,{error:'Something went wrong. Nothing was saved.'})}
}
