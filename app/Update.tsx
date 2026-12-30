'use client';
import {useEffect,useState} from 'react';
import {X} from './ToteIcons';

const SEEN='tote-update-seen';
/** Says once for each update that there is one, at the top in the middle, and loads it. */
export default function Update(){
 const [build,setBuild]=useState('');
 useEffect(()=>{const heard=(event:Event)=>{const next=(event as CustomEvent<string>).detail;let seen='';try{seen=localStorage.getItem(SEEN)||''}catch{}if(next!==seen)setBuild(next)};addEventListener('tote-update',heard);return()=>removeEventListener('tote-update',heard)},[]);
 if(!build)return null;
 return <div className="up" role="status"><span><b>There is an update.</b> Save your work, then refresh.</span><button type="button" className="sx-pill cw-main" onClick={()=>location.reload()}>Refresh</button><button type="button" className="ta-shut" aria-label="Close" title="Not now" onClick={()=>{try{localStorage.setItem(SEEN,build)}catch{}setBuild('')}}><X size={16}/></button></div>
}
