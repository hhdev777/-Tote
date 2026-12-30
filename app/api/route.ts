import {deliver} from '../../lib/mail';
import {Store,REMEMBER_SECONDS} from '../../lib/store';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const LIMIT=1024*1024;
// Browsers share cookies between ports, so a second company on this computer needs a name of its own (scripts/trial.mjs)
const COOKIE=/^[a-z_]{1,40}$/.test(process.env.TOTE_COOKIE||'')?process.env.TOTE_COOKIE!:'tote_session',SESSION=new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})(?:;|$)`);
/** What may leave an email to send. */
const MAILS=['post','mails.retry','mails.test'];
const answer=(status:number,body:object,headers:Record<string,string>={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});

/** The only address the pages talk to. port/web.py answers the same way. */
export async function POST(request:Request){
 // Only this computer, and only this app's own pages.
 const host=request.headers.get('host')||'',origin=request.headers.get('origin');
 if(!/^(127\.0\.0\.1|localhost)(:[0-9]+)?$/.test(host)||origin!==`http://${host}`||request.headers.get('content-type')!=='application/json')return answer(403,{error:'Request not allowed'});
 if(Number(request.headers.get('content-length')||0)>LIMIT)return answer(413,{error:'Request is too large'});
 let given:unknown;
 try{const text=await request.text();if(text.length>LIMIT)return answer(413,{error:'Request is too large'});given=JSON.parse(text)}catch{return answer(400,{error:'Request is not valid'})}
 const token=SESSION.exec(request.headers.get('cookie')||'')?.[1]||'';
 try{
  // Without Remember me the cookie goes when the browser closes, and the session ends after 12 hours in any case.
  const reply=new Store().handle(given,token);
  if(reply.status===200&&MAILS.includes(String((given as {action?:unknown}).action)))deliver().catch(console.error); // The answer does not wait for the mail server
  return answer(reply.status,reply.body,reply.token===undefined?{}:{'Set-Cookie':`${COOKIE}=${reply.token}; Path=/; HttpOnly; SameSite=Strict${reply.token?(given as {remember?:unknown}).remember===true?`; Max-Age=${REMEMBER_SECONDS}`:'':'; Max-Age=0'}`});
 }catch(error){console.error(error);return answer(500,{error:'Something went wrong. Nothing was saved.'})}
}
