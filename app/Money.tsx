// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {amount,useSession} from './api';
import {Triangle} from './ToteIcons';

/** The currency the figures are looked at in. Nothing that is kept changes: every amount stays in the currency of the company. */
export function useMoney(){
 const {boot,money,setMoney}=useSession(),own=boot.company!.currency,rates=(boot.rates||[]).filter(one=>one.rate),found=rates.find(one=>one.code===money),code=found?found.code:own,rate=found?Number(found.rate):1;
 return {own,code,rate,rates,set:setMoney,/** An amount of the company, in that currency. */show:(value:string|undefined)=>value?amount(rate===1?value:(Number(value)/rate).toFixed(2)):''};
}
/** Switches between the currencies, at the rate that is set for today. */
export function Currency(){
 const {own,code,rate,rates,set}=useMoney();if(!rates.length)return null;
 return <label className="mo"><span>Show in</span><span className="mo-box"><select aria-label="Show in currency" value={code} onChange={event=>set(event.target.value)}>{[own,...rates.map(one=>one.code)].map(one=><option key={one}>{one}</option>)}</select><i><Triangle size={10} style={{transform:'rotate(180deg)'}}/></i></span>{code!==own&&<small>{`Today: 1 ${code} = ${amount(String(rate))} ${own}`}</small>}</label>
}
const KEYS=['net','beforeNet','cost','margin','bare'];
/** The same figures in another currency. */
export function inMoney<T>(data:T,rate:number):T{
 if(rate===1||!data||typeof data!=='object')return data;if(Array.isArray(data))return data.map(one=>inMoney(one,rate)) as T;
 return Object.fromEntries(Object.entries(data).map(([key,value])=>[key,KEYS.includes(key)&&typeof value==='string'&&value?(Number(value)/rate).toFixed(2):inMoney(value,rate)])) as T;
}
