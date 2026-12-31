// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
// How things move on the screens. Movement stays small and short, stops for people whose device asks for less of it, and everyone can switch it off.
import {domAnimation,LazyMotion,MotionConfig} from 'motion/react';
import * as m from 'motion/react-m';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import type {Boot} from './api';

type Still=[boolean,(still:boolean)=>void];
const Context=createContext<Still>([false,()=>{}]);
/** Whether this person switched the movement off, and the switch. */
export const useStill=()=>useContext(Context);
export {m};
/** For what opens over the page: a list, a panel, a message. */
export const rise={initial:{opacity:0,y:-8},animate:{opacity:1,y:0},transition:{duration:.16}};
export function Moves({boot,children}:{boot:Boot;children:ReactNode}){
 const kept=!!boot.prefs?.learn?.still,[still,setStill]=useState(kept);useEffect(()=>setStill(kept),[boot.user?.id]);useEffect(()=>{document.documentElement.classList.toggle('cw-still',still)},[still]);
 return <Context.Provider value={[still,setStill]}><LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user" skipAnimations={still} transition={{duration:.22,ease:[.2,.7,.3,1]}}>{children}</MotionConfig></LazyMotion></Context.Provider>
}
/** The open screen. It comes in when another function is opened. */
export const Screen=({code,children}:{code:string;children:ReactNode})=><m.div key={code} className="cw-screen" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}}>{children}</m.div>;
/** One part of a page, a moment after the part before it. */
export const Part=({at,children}:{at:number;children:ReactNode})=><m.div className="ho-in" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{duration:.26,delay:Math.min(at,8)*.035}}>{children}</m.div>;
