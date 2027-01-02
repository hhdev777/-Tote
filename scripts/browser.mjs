// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// A small driver for headless Chrome, so the checks need no extra packages.
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const chrome=process.env.CHROME||['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome'].find(existsSync);
export async function browser(){
 if(!chrome)throw new Error('Set CHROME to the Chrome program');
 const profile=mkdtempSync(join(tmpdir(),'tote-chrome-')),child=spawn(chrome,['--headless=new','--remote-debugging-port=0','--no-first-run','--hide-scrollbars','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
 const url=await new Promise((done,fail)=>{let seen='';child.stderr.on('data',part=>{seen+=part;const at=/ws:\/\/\S+/.exec(seen);if(at)done(at[0])});child.on('exit',()=>fail(new Error('Chrome did not start')))});
 const target=(await (await fetch(url.replace(/^ws:\/\/([^/]+).*/,'http://$1/json'))).json()).find(item=>item.type==='page'),socket=new WebSocket(target.webSocketDebuggerUrl),waiting=new Map(),problems=[];let id=0;
 await new Promise(done=>{socket.onopen=done});
 socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.id===0)return;if(m.id){const {done,fail}=waiting.get(m.id);waiting.delete(m.id);m.error?fail(new Error(m.error.message)):done(m.result)}else if(m.method==='Page.javascriptDialogOpening')socket.send(JSON.stringify({id:0,method:'Page.handleJavaScriptDialog',params:{accept:true}}));else if(m.method==='Runtime.exceptionThrown')problems.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')problems.push(m.params.args.map(a=>a.value||a.description).join(' '))};
 const send=(method,params={})=>new Promise((done,fail)=>{waiting.set(++id,{done,fail});socket.send(JSON.stringify({id,method,params}))});
 for(const area of ['Page','Runtime','Network'])await send(area+'.enable');
 const run=async code=>{const {result,exceptionDetails}=await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true});if(exceptionDetails)throw new Error(exceptionDetails.exception?.description||exceptionDetails.text);return result.value};
 const until=async(code,what=code)=>{for(let i=0;i<100;i++){if(await run(code).catch(()=>false))return;await new Promise(done=>setTimeout(done,50))}throw new Error(`Waited too long for ${what}. The page says: ${await run('(document.querySelector(".sf")||document.body).innerText.slice(0,900)')}`)};
 const goes=async cell=>{const text=await run(`(${cell}).textContent.trim()`);await run(`(${cell}).closest('tr').querySelector('.bb-act button').click()`);const item=`[...document.querySelectorAll('.bb-menu button')].find(b=>b.innerText.trim().endsWith(${JSON.stringify(text)}))`;await until(`!!(${item})`,`${text} in the menu of its line`);await run(`(${item}).click()`)};
 return {run,until,problems,send,
  open:async url=>{await send('Page.navigate',{url});await until("document.readyState==='complete'&&!!document.querySelector('.application>*')",url)},
  size:(width,height,dark)=>Promise.all([send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false}),send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:dark?'dark':'light'}]})]),
  picture:async path=>writeFileSync(path,Buffer.from((await send('Page.captureScreenshot')).data,'base64')),
  // The button of the page itself; one of the bar at the left only when the page has none of that name
 click:async(text,scope='document')=>{const find=`(all=>(all.some(b=>!b.closest('.ra'))?all.filter(b=>!b.closest('.ra')):all).find(b=>!b.disabled))([...${scope}.querySelectorAll('button,a')].filter(b=>(b.innerText.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)})&&b.getClientRects().length))`;// A number in a table is opened from the menu of its line
  const cell=`[...${scope}.querySelectorAll('[data-goes]')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&e.getClientRects().length)`;await until(`!!(${find})||!!(${cell})`,`button ${text}`);if(await run(`!!(${find})`))await run(`(${find}).click()`);else await goes(cell)},
 /** Opens what the first line that leads somewhere leads to, from its menu. */
 follow:async(scope='document')=>{const cell=`${scope}.querySelector('[data-goes]')`;await until(`!!${cell}`,'a line that leads somewhere');await goes(cell)},
  /** Types into the field with this label, as a person would. */
  fill:async(label,value)=>{const find=`(document.querySelector('[aria-label=${JSON.stringify(label)}]')||[...document.querySelectorAll('.sf-label>span:first-child')].find(s=>s.textContent===${JSON.stringify(label)})?.closest('label').querySelector('input,select,textarea'))`;await until(`!!${find}`,`field ${label}`);
   await until(`(()=>{const f=${find};return f.tagName!=='SELECT'||[...f.options].some(one=>one.value===${JSON.stringify(value)})})()`).catch(()=>{}); // The choices of a list arrive on their own
   await run(`(()=>{const f=${find},p=f.tagName==='SELECT'?HTMLSelectElement:f.tagName==='TEXTAREA'?HTMLTextAreaElement:HTMLInputElement;f.focus();Object.getOwnPropertyDescriptor(p.prototype,'value').set.call(f,${JSON.stringify(value)});if(f.value!==${JSON.stringify(value)})throw new Error('No choice '+${JSON.stringify(value)}+' in '+${JSON.stringify(label)});f.dispatchEvent(new Event(f.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`)},
  tick:async label=>{const find=`(document.querySelector('input[type=checkbox][aria-label=${JSON.stringify(label)}]')||[...document.querySelectorAll('.tp-list label,.cw-tick')].find(e=>e.innerText.includes(${JSON.stringify(label)}))?.querySelector('input'))`;await until(`!!(${find})`,`box ${label}`);await run(`(${find}).click()`)},
  cookie:(url,cookies)=>Promise.all(cookies.split('; ').map(one=>{const at=one.indexOf('=');return send('Network.setCookie',{url,name:one.slice(0,at),value:one.slice(at+1)})})),
  close:()=>{socket.close();child.kill();setTimeout(()=>rmSync(profile,{recursive:true,force:true}),500)}};
}
