// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useRef} from 'react';
import legal from '../lib/legal.json';

/** Whose app this is, what is not allowed, and what is kept about people. The same text as LICENSE. */
export default function Legal({door}:{/** On the sign-in page. */door?:boolean}){
 const box=useRef<HTMLDialogElement>(null);
 return <><div className="lg"><span>{legal.short}</span><button type="button" onClick={()=>box.current?.showModal()}>Legal notice and privacy</button>{door&&<span>Sign-ins, IP addresses, time spent and actions are recorded.</span>}</div>
  <dialog ref={box} className="lg-box" aria-label="Legal notice and privacy" onClick={event=>{if(event.target===box.current)box.current.close()}}><div><h2>Legal notice and privacy</h2><p><b>{legal.short}</b></p>{legal.sections.map(part=><section key={part.title}><h3>{part.title}</h3>{part.lines.map(line=><p key={line}>{line}</p>)}</section>)}<button type="button" className="sx-pill cw-main" onClick={()=>box.current?.close()}>Close</button></div></dialog></>
}
