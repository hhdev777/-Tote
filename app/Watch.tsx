'use client';
import {useEffect} from 'react';
import {note} from './api';

const LONG=3000;
/** Tells the user log what only the page can see: the screen opened, printing, and signs that someone copies the app. */
export default function Watch({screen}:{screen:string}){
 useEffect(()=>{note('screen',screen)},[screen]);
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   const command=event.ctrlKey||event.metaKey,code=event.code;
   if(command&&!event.shiftKey&&!event.altKey&&code==='KeyS'){event.preventDefault();note('save')}
   else if(command&&code==='KeyU')note('source');
   else if(code==='F12'||command&&(event.shiftKey||event.altKey)&&(code==='KeyI'||code==='KeyJ'||code==='KeyC'))note('tools');
  };
  const copy=()=>{const many=String(getSelection()||'').length;if(many>LONG)note('copy',`${many} characters`)},print=()=>note('print',document.querySelector('.sx-title h1')?.textContent||'');
  addEventListener('keydown',key);document.addEventListener('copy',copy);addEventListener('beforeprint',print);
  return()=>{removeEventListener('keydown',key);document.removeEventListener('copy',copy);removeEventListener('beforeprint',print)};
 },[]);
 return null;
}
