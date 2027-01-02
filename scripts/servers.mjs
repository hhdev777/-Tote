// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Starts both versions on throwaway databases, for the checks. The real database is never touched.
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=new URL('..',import.meta.url).pathname,running=[],folder=mkdtempSync(join(tmpdir(),'tote-check-'));
export const secret=()=>randomBytes(12).toString('hex');
export async function start(version,port,name){
 const path=join(folder,name+'.sqlite'),env={...process.env,TOTE_DB:path,PORT:String(port)};
 const busy=await fetch(`http://127.0.0.1:${port}/`).then(()=>true,()=>false);if(busy)throw new Error(`Port ${port} is in use`);
 running.push(version==='python'?spawn('python3',['-m','port.web'],{cwd:root,env,stdio:['ignore','ignore','inherit']}):spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env,stdio:['ignore','ignore','inherit']}));
 for(let i=0;i<100;i++){if(await fetch(`http://127.0.0.1:${port}/`).then(r=>r.ok,()=>false))return new Client(port,path);await new Promise(done=>setTimeout(done,100))}
 throw new Error(`${version} did not start`);
}
/** The folder goes once the servers are gone: one that is still closing its database would write into it again. */
export function stop(){
 const gone=()=>{if(running.every(child=>child.exitCode!==null||child.signalCode!==null))rmSync(folder,{recursive:true,force:true})};
 for(const child of running){child.once('exit',gone);child.kill()}gone();
}
export class Client{
 constructor(port,path,cookie=''){this.port=port;this.path=path;this.cookie=cookie}
 /** The same version and database, for someone else. */
 other(cookie=''){return new Client(this.port,this.path,cookie)}
 async send(action,rest={},headers={}){
  const origin=`http://127.0.0.1:${this.port}`,response=await fetch(origin+'/api',{method:'POST',headers:{'Content-Type':'application/json','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36',Origin:origin,Cookie:this.cookie,...headers},body:typeof rest==='string'?rest:JSON.stringify({...rest,action})}),set=response.headers.get('set-cookie');
  // As a browser does: each cookie by its name
  for(const one of response.headers.getSetCookie()){const pair=one.split(';')[0],name=pair.split('=')[0]+'=';this.cookie=[...this.cookie.split('; ').filter(old=>old&&!old.startsWith(name)),pair].join('; ')}
  return {status:response.status,body:await response.json(),set};
 }
}
export const company=(more={})=>({name:'Test company',legalName:'Test company legal',logo:'',address:'',phone:'',email:'',registrationNumber:'',taxNumber:'',country:'LB',currency:'USD',fiscalYearStart:'01/01',site:'T1',siteName:'Test site',posting:'By hand',/* Step by step, so that each rule is tried by itself. check-posting.mjs tries the usual way */
 prefixes:{quote:'Q',order:'O',delivery:'D',return:'R',invoice:'I',credit:'C',payment:'P',request:'PQ',porder:'PO',receipt:'PR',preturn:'PB',pinvoice:'PI',pcredit:'PC',ppayment:'PP',stockin:'SI',stockout:'SO',entry:'E',transfer:'TRF',count:'CNT'},
 customerAccount:'',supplierAccount:'',salesAccount:'',purchaseAccount:'',bankAccount:'',taxCollected:'',taxDeductible:'',...more});
export const accounts={customerAccount:'A100',supplierAccount:'A150',salesAccount:'A200',purchaseAccount:'A250',bankAccount:'A300',taxCollected:'A400',taxDeductible:'A450'};
