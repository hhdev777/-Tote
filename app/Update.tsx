'use client';
import {useEffect,useRef,useState} from 'react';
import {X} from './ToteIcons';

const LATER=10*60000;
/** Says at the top in the middle that the app has been updated, and loads it. Who closes it is told again after ten minutes, until the page is refreshed. */
export default function Update(){
 const [shown,setShown]=useState(false),until=useRef(0);
 useEffect(()=>{const heard=()=>{if(Date.now()>=until.current)setShown(true)};addEventListener('tote-update',heard);return()=>removeEventListener('tote-update',heard)},[]);
 if(!shown)return null;
 return <div className="up" role="status"><span><b>The software has been updated.</b> Save your work, then refresh.</span><button type="button" className="sx-pill cw-main" onClick={()=>location.reload()}>Refresh</button><button type="button" className="ta-shut" aria-label="Close" title="Later" onClick={()=>{until.current=Date.now()+LATER;setShown(false)}}><X size={16}/></button></div>
}
