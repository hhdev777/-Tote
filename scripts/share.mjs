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
const tunnel=spawn('cloudflared',['tunnel','--config','/dev/null','--no-autoupdate','--url',`http://127.0.0.1:${port}`],{stdio:['ignore','ignore','pipe']});let known='';
const end=code=>{rmSync(file,{force:true});tunnel.kill();process.exit(code)};
tunnel.stderr.on('data',part=>{const found=/https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(part))?.[0];if(found&&!known){known=found;writeFileSync(file,found,{mode:0o600});console.log(`Tote is open at ${found}\nuntil ${new Date(Date.now()+Number(days)*864e5).toLocaleString('en-GB')}. Now make the links in Setup, Temporary links.`)}});
tunnel.on('error',()=>{console.error('cloudflared is not installed');end(1)});tunnel.on('exit',()=>end(known?0:1));
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,()=>end(0));
const until=Date.now()+Number(days)*864e5;setInterval(()=>{if(Date.now()>until){console.log('The days are over');end(0)}},60000);
