// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {createContext,useCallback,useContext,useEffect,useState} from 'react';
export type User={id?:number;username:string;name:string;role:string;permissions:string[];sites:string[];active:boolean;password?:string;/** The login the company was created with. Nobody else changes it. */owner?:boolean};
export type Company=Record<string,any>;
export type Site={code:string;name:string;region:string;active:boolean;address?:string;phone?:string};
export type Boot={state:'setup'|'signin'|'ready';/** An administrator looks at this account, and changes nothing. */looking?:boolean;/** The login the company was created with: only it is told of signs of copying. */owner?:boolean;company?:Company;user?:User;sites?:Site[];/** Of each region by its name, and of each category and brand by its code. */colors?:Record<string,Record<string,string>>;/** The name of each account by its number, for who may see them. */accounts?:Record<string,string>;/** What one of each currency is worth today. */rates?:{code:string;name:string;rate:string;from:string}[];prefs?:Record<string,any>};
/** The branches picked at the top. Every list, inquiry and report shows only these; none picked means all. */
let picked:string[]=[];
export const pickSites=(sites:string[])=>{picked=sites};
const SCOPED=['documents.list','lists','bank.list','bank.open','choices','movements.list','entries.list','entries.account','balances','balances.currency','stock.list','stock.expiry','stock.speed','statement','invoices.daily','events.list','discounts.list','sales.table','sales.detail','aged','cashiers','home','hub','dashboard','waiting','figures','customers.map','mails.list'];
/** The login an administrator looks at in this tab, if any. */
const LOOK='tote-look';
export const looking=()=>{try{return sessionStorage.getItem(LOOK)||''}catch{return ''}};
export const stopLooking=()=>{try{sessionStorage.removeItem(LOOK)}catch{}};
/** Opens the home page as this person sees it, or one's own again. Everything on the page is loaded anew. */
export const look=(username='')=>{if(username)sessionStorage.setItem(LOOK,username);else stopLooking();location.assign('/')};
export class ApiError extends Error{constructor(message:string,public status:number){super(message)}}
export async function api(action:string,rest:object={}):Promise<any>{
 let response:Response;const as=looking();
 const asked=JSON.stringify({...(picked.length&&SCOPED.includes(action)?{sites:picked}:{}),...rest,...(as?{as}:{}),action});
 // What someone arranged is still kept when the page is left at once. A browser takes no more than 64 KB that way
 try{response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:asked,keepalive:action==='prefs.save'&&asked.length<16000})}catch{throw new ApiError('The app is not answering. Check that it is running.',0)}
 const build=response.headers.get('X-Tote-Build');if(build&&build!==process.env.BUILD)dispatchEvent(new CustomEvent('tote-update',{detail:build}));
 const body=await response.json().catch(()=>({error:'The app gave no answer'}));
 if(body.vpn)dispatchEvent(new CustomEvent('tote-vpn',{detail:body.error})); // Nothing stays on the page either
 if(!response.ok)throw new ApiError(body.error||'Something went wrong',response.status);
 if(['create','post','validate','release','discount.ask','discount.decide'].includes(action))dispatchEvent(new Event('tote-saved'));
 if(action==='currencies.save')dispatchEvent(new Event('tote-rates'));
 return body;
}
/** A line in the user log. It never stands in the way of the work. */
export const note=(what:string,detail='')=>{api('log.note',{what,detail}).catch(()=>{})};
type Session={boot:Boot;can:(permission:string)=>boolean;go:(code:string,rest?:Record<string,string>,/** Opened from a line, also when it says nothing of it: Close comes back. */down?:boolean)=>void;/** Back to the line this was opened from, or home. */close:()=>void;params:URLSearchParams;/** The branches picked at the top, or none for all. */picked:string[];/** The currency the figures are looked at in. */money:string;setMoney:(currency:string)=>void;/** Signed out elsewhere, or the profile changed. */refresh:()=>Promise<void>;/** Signs out. */leave:()=>Promise<void>};
/** What is asked before the open page is left, when something on it is not done yet. The page sets it and the frame asks. */
export const leaving={ask:''};
export const SessionContext=createContext<Session>(null!);
export const useSession=()=>useContext(SessionContext);
/** What a request answers, loaded when the screen opens. */
export function useLoad<T=any>(action:string|null,rest:object={}){
 const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),{refresh,picked}=useSession(),key=JSON.stringify(rest),places=picked.join();
 const load=useCallback(async()=>{if(!action)return;try{setData(await api(action,JSON.parse(key)));setError('')}catch(problem){if((problem as ApiError).status===401)await refresh();setError((problem as Error).message)}},[action,key,places]);
 useEffect(()=>{setData(null);load()},[load]);
 return {data,error,load};
}
/** Runs a save, keeping its message and whether it is under way. */
export function useSave(){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),{refresh}=useSession();
 async function save(work:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await work()}catch(problem){if((problem as ApiError).status===401)await refresh();setError((problem as Error).message)}finally{setBusy(false)}}
 return {error,busy,save,setError};
}
/** 1234.5000 as 1,234.50 */
export function amount(value:string|undefined,least=2){
 if(!value)return '';const [whole,part='']=value.split('.'),cut=part.replace(/0+$/,'').padEnd(least,'0');
 return whole.replace(/\B(?=(\d{3})+$)/g,',')+(cut?'.'+cut:'');
}
export const quantity=(value:string|undefined)=>amount(value,0);
/** A number as typed, with Arabic digits or thousands commas, the way the app keeps it. */
export const typed=(value:string)=>value.trim().replace(/[٠-٩]/g,digit=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace('٫','.').replace(/[,٬\s]/g,'');
export const day=(value:string)=>value.split('-').reverse().join('/');
/** The lines of a table as a file for a spreadsheet. A text that would be read there as a formula is kept as text. */
export function saveCsv(name:string,rows:string[][]){
 const cell=(value:string)=>`"${/^[=+@\t\r-]/.test(value)&&!/^-?[\d.,]+$/.test(value)?"'":''}${value.replaceAll('"','""')}"`,url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');
 note('download',name);link.href=url;link.download=name+'.csv';link.click();URL.revokeObjectURL(url);
}
/** What someone is called by their work. The login the company was created with is the developer's: it does all an administrator does, and is closed to the others. */
export const roleOf=(user:User,owner=user.owner)=>owner?'Developer':user.role;
/** Puts the colour someone chose for themselves on the page. */
export const wear=(chosen?:unknown)=>{document.documentElement.dataset.tone=typeof chosen==='string'?chosen:'teal';document.querySelector('meta[name=theme-color]')?.setAttribute('content',getComputedStyle(document.documentElement).getPropertyValue('--sx-bar').trim())};
