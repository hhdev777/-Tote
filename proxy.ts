// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Before any page: turns away copying tools and unknown addresses, and tells the administrator. port/web.py does the same.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {NextResponse,type NextRequest} from 'next/server';
import legal from './lib/legal.json';
import watch from './lib/watch.json';
import {kept} from './lib/cloud';
import {outside,Store} from './lib/store';
import {callerOf,isHere,suspect} from './lib/watch';

/** What the browser may run: the app's own files, and the few scripts in its pages by their digest (scripts/build.mjs). Not under next dev, which has none. */
const scripts=(()=>{try{return readFileSync(join(process.cwd(),'.next/scripts.txt'),'utf8')}catch{return ''}})();
const passed=()=>{const next=NextResponse.next();if(scripts)next.headers.set('Content-Security-Policy',`${watch.policy} ${scripts}`);return next};
export async function proxy(request:NextRequest){
 const host=request.headers.get('host')||'',here=isHere(host),caller=callerOf(request.headers,here),path=request.nextUrl.pathname;
 const strange=!here&&`https://${host}`!==outside(),what=strange?'Opened under an unknown address':suspect(here,path,caller.agent);
 if(!what)return passed();
 try{await kept(()=>new Store().strange(caller,what,strange?host:path))}catch(error){console.error(error)}
 return new NextResponse(legal.short,{status:403,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
}
