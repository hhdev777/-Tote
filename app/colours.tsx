// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useState} from 'react';
import {isColor,PALETTE,shade} from '../lib/colors';
import profile from '../lib/profile.json';
import {useSession} from './api';
import {COLORS,GREY} from './charts';
import './colours.css';

/** What has a colour of its own, kept with its record: the same on every screen, for everyone. */
export const OWN=['region','category','brand'];
/** The colour of a region, category or brand; grey for none, and for what is not known. The two groups are fixed, so theirs are too. */
export function useColours(){const {boot}=useSession();return (dim:string,key:string)=>dim==='group'?COLORS[profile.groups.indexOf(key)]||GREY:boot.colors?.[dim]?.[key]||GREY}
/** Its colour next to its name, where a list or table names it. Nothing for what has no colour of its own. */
export function Mark({dim,id}:{dim:string;id:string}){const color=useColours();return OWN.includes(dim)?<i className="co-mark" aria-hidden="true" data-colour={`${dim}:${id}`} style={{background:color(dim,id)}}/>:null}
/** Chooses the colour of a record. One that another has cannot be taken. */
export function Colour({what,value,taken,onChange}:{what:string;/** Empty: given when it is saved. */value:string;/** Who has which. */taken:Map<string,string>;onChange?:(color:string)=>void}){
 const [open,setOpen]=useState(false),rows=Math.max(1,Math.ceil((taken.size+16)/PALETTE.length)),list=Array.from({length:PALETTE.length*rows},(_,at)=>shade(at)).filter((color,at,all)=>isColor(color)&&all.indexOf(color)===at);if(value&&!list.includes(value))list.push(value);
 return <div className="co-pick"><div className="co-now"><b>Colour</b><i className="co-chip" data-colour={value} style={value?{background:value}:undefined}/><span>{value?`Of this ${what} on every screen`:'Given when it is saved'}</span>{onChange&&<button type="button" className="sx-pill" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close':'Change colour'}</button>}</div>
  {open&&onChange&&<fieldset className="co-list"><legend>Those with a line through belong to another {what}.</legend>{list.map((color,at)=>{const holder=taken.get(color),name=`Colour ${at+1}${holder?`, taken by ${holder}`:''}`;return <label key={color} title={name}><input type="radio" name="colour" aria-label={name} checked={value===color} disabled={!!holder} onChange={()=>onChange(color)}/><i style={{background:color}}/></label>})}</fieldset>}</div>
}
