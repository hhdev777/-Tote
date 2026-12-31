// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Wakes the phones and computers that have something new to show. port/push.py does the same in Python: change both together.
import {createPrivateKey,sign} from 'node:crypto';
import {kept} from './cloud';
import {deliver} from './mail';
import {claim,settle} from './notices';
import {Store} from './store';

const WAIT=10000,HOURS=12;
const part=(value:object)=>Buffer.from(JSON.stringify(value)).toString('base64url');
export async function push(){
 let work:Record<string,any>={devices:[]};await kept(()=>new Store().quiet(self=>{work=claim(self)}));if(!work.ids)return;
 const {d,x,y}=work.key,key=createPrivateKey({key:{kty:'EC',crv:'P-256',d,x,y},format:'jwk'}),gone:number[]=[];let reached=!work.devices.length;
 await Promise.all(work.devices.map(async({id,endpoint}:{id:number;endpoint:string})=>{
  const said=`${part({typ:'JWT',alg:'ES256'})}.${part({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+HOURS*3600,sub:work.from||'mailto:notifications@example.com'})}`,token=`${said}.${sign('sha256',Buffer.from(said),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')}`;
  try{
   const got=await fetch(endpoint,{method:'POST',redirect:'error',headers:{TTL:'86400',Urgency:'high',Authorization:`vapid t=${token}, k=${work.publicKey}`},signal:AbortSignal.timeout(WAIT)});await got.arrayBuffer();
   if(got.ok)reached=true;else if(got.status===404||got.status===410){gone.push(id);reached=true}else console.error(`Notification refused: ${got.status} by ${new URL(endpoint).hostname}`);
  }catch(problem){console.error(`Notification not sent: ${(problem as Error).message}`)}
 }));
 if(gone.length||!reached)await kept(()=>new Store().quiet(self=>settle(self,work.ids,gone,reached)));
}
/** Everything that waits to leave. */
export const leave=()=>Promise.all([push().catch(console.error),deliver().catch(console.error)]);
/** Looks after what the clock brings, and sends it. */
export async function clock(){if(await kept(()=>new Store().clock()))await leave()}
