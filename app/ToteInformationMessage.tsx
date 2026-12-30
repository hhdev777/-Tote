// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useId,useRef} from 'react';
import {Info,CircleAlert,X} from './ToteIcons';
import './tote-popup.css';

type Props={title:string;message:string;onClose:(reason?:'ok'|'close'|'escape')=>void;severity?:'information'|'error';/** The word on the button that goes ahead, beside one that does not. */ask?:string};
export default function ToteInformationMessage({title,message,onClose,severity='information',ask}:Props){
 const dialog=useRef<HTMLDialogElement>(null),okButton=useRef<HTMLButtonElement>(null),closeRef=useRef(onClose);
 const titleId=useId(),messageId=useId();closeRef.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const element=dialog.current;
  element?.showModal();
  okButton.current?.focus();
  return()=>{if(element?.open)element.close();if(previous?.isConnected)previous.focus();};
 },[]);
 return <dialog ref={dialog} className={'tote-information-message'+(severity==='error'?' tote-information-message-error':'')} role={severity==='error'?'alertdialog':undefined} aria-labelledby={titleId} aria-describedby={messageId} onCancel={event=>{event.preventDefault();if(severity==='error')event.stopPropagation();closeRef.current('escape');}}>
  <header>{severity==='error'?<CircleAlert className="tote-information-message-icon" size={24}/>:<Info className="tote-information-message-icon" size={24}/>}<h2 id={titleId}>{title}</h2><button className="tote-information-message-close" type="button" aria-label={severity==='error'?'Close error message':'Close information message'} onClick={()=>onClose('close')}><X size={16}/></button></header>
  <pre id={messageId}>{message}</pre>
  <footer>{ask&&<button className="sx-pill" type="button" onClick={()=>onClose('close')}>Cancel</button>}<button ref={okButton} className="tote-information-message-ok" type="button" autoFocus onClick={()=>onClose('ok')}>{ask||'Ok'}</button></footer>
 </dialog>;
}
