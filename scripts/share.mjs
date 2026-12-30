// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Opens Tote to other places for some days, through a temporary Cloudflare address. Needs cloudflared, and this computer awake.
//   npm run share                 the trial company (port 3402) for 3 days
//   npm run share -- 3401 3       the real one
// Everyone with the address sees the sign-in page. Stop it with Ctrl+C: the address is then gone.
import {spawn} from 'node:child_process';
import {rmSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
const [port='3402',days='3']=process.argv.slice(2),data=join(homedir(),'Library/Application Support');
if(!/^(3401|3402|3410)$/.test(port)||!(Number(days)>0&&Number(days)<=7)){console.error('Say: npm run share -- <3401, 3402 or 3410> <days, at most 7>');process.exit(1)}
const file=join(port==='3402'?process.env.TOTE_TRIAL||join(data,'tote-trial'):dirname(process.env.TOTE_DB||join(data,'tote/tote.sqlite')),'address.txt');
if(!await fetch(`http://127.0.0.1:${port}/`).then(r=>r.ok,()=>false)){console.error(`Nothing answers on port ${port}. Start Tote first.`);process.exit(1)}
const until=Date.now()+Number(days)*864e5,wait=ms=>new Promise(done=>setTimeout(done,ms));let tunnel,ending=false;
const end=code=>{ending=true;rmSync(file,{force:true});tunnel?.kill();process.exit(code)};
/** Whether the address is known to the internet and Tote answers there. The name is asked of a public resolver, so that a miss is not remembered here. */
const works=async address=>{try{const name=new URL(address).hostname,answer=await fetch(`https://cloudflare-dns.com/dns-query?name=${name}&type=A`,{headers:{accept:'application/dns-json'},signal:AbortSignal.timeout(8000)}).then(r=>r.json());if(!answer.Answer?.length)return false;return await fetch(address,{headers:{'User-Agent':'Mozilla/5.0 Safari'},signal:AbortSignal.timeout(8000)}).then(r=>r.ok)}catch{return false}};
/** One tunnel: its address once it works, or nothing. */
const open=()=>new Promise(done=>{
 tunnel=spawn('cloudflared',['tunnel','--config','/dev/null','--no-autoupdate','--url',`http://127.0.0.1:${port}`],{stdio:['ignore','ignore','pipe']});const mine=tunnel;let seen='',over=false;const finish=value=>{if(!over){over=true;done(value)}};
 tunnel.on('error',()=>{console.error('cloudflared is not installed');end(1)});tunnel.on('exit',()=>{finish('');if(!ending&&mine===tunnel&&known){console.log('The connection ended: this address no longer works');end(1)}});
 tunnel.stderr.on('data',async part=>{const found=/https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(part))?.[0];if(!found||seen)return;seen=found;for(let at=0;at<15&&!over;at++){await wait(4000);if(await works(found))return finish(found)}finish('')});
});
let known='';
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,()=>end(0));
for(let at=1;at<=5&&!known;at++){known=await open();if(!known){console.log(`Address ${at} was not published. Trying another.`);tunnel.kill()}}
if(!known){console.error('Cloudflare gave no address that works. Try again later.');end(1)}
writeFileSync(file,known,{mode:0o600});console.log(`Tote is open at ${known}\nuntil ${new Date(until).toLocaleString('en-GB')}. Now make the links in Setup, Temporary links.`);
setInterval(()=>{if(Date.now()>until){console.log('The days are over');end(0)}},60000);
