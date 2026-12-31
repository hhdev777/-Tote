// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// The colours of regions, categories and brands: 64 that stay apart, for people who see colours differently too, on light and on dark, and shades
// of them after that. None is grey (that is for "others" and "none") or the blue of the app (that is for all sales together).
// port/colors.py is the same code in Python: change both together (scripts/check-colors.mjs compares them).
import palette from './colors.json';
export const PALETTE:string[]=palette;
const SHADES=20,MADE=PALETTE.length*(SHADES+1),RESERVED='#257de0';
/** The colours in the order they are given: the list, then darker ones of it, then paler ones. */
export function shade(at:number):string{
 const step=Math.floor(at/PALETTE.length),half=SHADES/2,base=PALETTE[at%PALETTE.length];
 return '#'+[1,3,5].map(n=>parseInt(base.slice(n,n+2),16)).map(c=>step<=half?Math.floor(c*(24-step)/24):c+Math.floor((255-c)*(step-half)/24)).map(c=>c.toString(16).padStart(2,'0')).join('');
}
const every=new Set(Array.from({length:MADE},(_,at)=>shade(at)).filter(color=>color!==RESERVED));
export const isColor=(color:string)=>every.has(color);
/** The first colour that is free. */
export function nextColor(taken:Set<string>):string{
 for(const color of every)if(!taken.has(color))return color;
 for(let at=0x2040c0;;at++){const color='#'+at.toString(16);if(!taken.has(color))return color} // More than 1,300 in one group
}
