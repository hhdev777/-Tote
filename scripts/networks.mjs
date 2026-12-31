// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Builds lib/networks.json: the VPN and datacenter address ranges a sign-in is turned away from (lib/watch.ts, port/watch.py).
// Run now and then to refresh it:  node scripts/networks.mjs
// It reads public lists (X4BNet/lists_vpn, free to use). Pass local files instead of fetching: node scripts/networks.mjs a.txt b.txt
import {readFileSync,writeFileSync} from 'node:fs';
const SOURCES=['https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt','https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt','https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv6.txt','https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv6.txt'];
const given=process.argv.slice(2),out=new URL('../lib/networks.json',import.meta.url);

/** An IPv4 or IPv6 address as a whole number, with its family (4 or 6), or null if it is neither. */
function toNumber(ip){
 if(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){const parts=ip.split('.').map(Number);if(parts.some(n=>n>255))return null;return [4,BigInt(parts[0]*2**24+parts[1]*2**16+parts[2]*256+parts[3])]}
 if(ip.includes(':')){const half=ip.split('::');if(half.length>2)return null;const head=half[0]?half[0].split(':'):[],tail=half[1]!==undefined?(half[1]?half[1].split(':'):[]):null;const full=tail===null?head:[...head,...Array(8-head.length-tail.length).fill('0'),...tail];if(full.length!==8||full.some(p=>!/^[0-9a-fA-F]{1,4}$/.test(p)))return null;let n=0n;for(const p of full)n=(n<<16n)+BigInt(parseInt(p,16));return [6,n]}
 return null;
}
/** The first and last address of a CIDR block (a.b.c.d/n), with its family, or null. */
function range(line){
 const [ip,bitsText]=line.trim().split('/');const got=toNumber(ip);if(!got||bitsText===undefined)return null;
 const [family,start]=got,width=family===4?32n:128n,bits=BigInt(bitsText);if(bits<0n||bits>width)return null;
 const size=1n<<(width-bits);return [family,start-start%size,start-start%size+size-1n];
}
/** Puts overlapping or touching ranges together, so the list is short and a search is quick. */
function merge(ranges){
 ranges.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);const out=[];
 for(const [start,end] of ranges){const last=out[out.length-1];if(last&&start<=last[1]+1n){if(end>last[1])last[1]=end}else out.push([start,end])}
 return out;
}
const text=given.length?given.map(f=>readFileSync(f,'utf8')).join('\n'):(await Promise.all(SOURCES.map(async u=>{const r=await fetch(u);if(!r.ok)throw new Error(`${u}: ${r.status}`);return r.text()}))).join('\n');
const v4=[],v6=[];
for(const line of text.split('\n')){if(!line.trim()||line.startsWith('#'))continue;const got=range(line);if(!got)continue;(got[0]===4?v4:v6).push([got[1],got[2]])}
const m4=merge(v4),m6=merge(v6);
// v4 fits a plain number; v6 is kept as text. Flat arrays, to keep the file small.
writeFileSync(out,JSON.stringify({made:new Date().toISOString().slice(0,10),v4:m4.flatMap(([s,e])=>[Number(s),Number(e)]),v6:m6.flatMap(([s,e])=>[String(s),String(e)])}));
console.log(`networks.json: ${m4.length} IPv4 ranges, ${m6.length} IPv6 ranges, ${(readFileSync(out).length/1048576).toFixed(2)} MB`);
