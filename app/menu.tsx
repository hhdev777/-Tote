// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {createContext,useContext} from 'react';
import all from '../lib/menu.json';
export type Item={kind:string;id:string;label:string;code?:string;star?:boolean;/** The permission it takes, 'admin', 'owner' (the login the company was created with), or 'everyone' who may open something. */needs?:string;/** Not for an administrator, who has the same figures under Executive. */staff?:boolean;/** Not in the menu; its address still opens it. */off?:boolean;children?:Item[]};
export type Module={id:string;label:string;groups:{id:string;label:string;columns:Item[][]}[]};
/** The menu with only what this person may open. */
export function menuFor(may:(item:Item)=>boolean):Module[]{
 const keep=(items:Item[]):Item[]=>items.map(item=>item.children?{...item,children:keep(item.children)}:item).filter(item=>item.children?item.children.length:may(item));
 return (all as Module[]).map(area=>({...area,groups:area.groups.map(group=>({...group,columns:group.columns.map(keep).filter(column=>column.length)})).filter(group=>group.columns.length)})).filter(area=>area.groups.length);
}
const flat=(items:Item[]):Item[]=>items.flatMap(item=>item.children?flat(item.children):[item]);
export const linksOf=(menu:Module[])=>menu.flatMap(area=>area.groups.flatMap(group=>flat(group.columns.flat())));
export const Menu=createContext<Module[]>([]);
export const useMenu=()=>useContext(Menu);
/** Where a function sits in the menu, for the path above its title. */
export function crumbsOf(code:string):string[]{
 const inside=(items:Item[],path:string[]):string[]|null=>{for(const item of items){if(item.code===code)return path;const found=item.children&&inside(item.children,[...path,item.label]);if(found)return found}return null};
 for(const area of all as Module[])for(const group of area.groups){const found=inside(group.columns.flat(),['All',area.label,group.label]);if(found)return found}
 return ['All'];
}
