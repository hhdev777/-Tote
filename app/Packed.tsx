// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useLayoutEffect,useRef,type ReactNode} from 'react';

/** Puts narrow cards into the columns so that they come out as even as they can. The order holds as far as that allows. */
function share(heights:number[],columns:number){
 const place=heights.map(()=>0),sums=Array<number>(columns).fill(0),spread=()=>Math.max(...sums)-Math.min(...sums);
 heights.forEach((height,at)=>{const least=sums.indexOf(Math.min(...sums));place[at]=least;sums[least]+=height});
 for(let turn=0;turn<60;turn++){ // Then a card moves, or two change places, for as long as that evens the columns
  let best=spread(),found:[number,number,number,number]|null=null;
  const tried=(a:number,to:number,b=-1)=>{const from=place[a],by=heights[a]-(b<0?0:heights[b]);sums[from]-=by;sums[to]+=by;if(spread()<best-1){best=spread();found=[a,to,b,from]}sums[from]+=by;sums[to]-=by};
  heights.forEach((_,a)=>{for(let to=0;to<columns;to++)if(to!==place[a])tried(a,to);for(let b=a+1;b<heights.length;b++)if(place[b]!==place[a])tried(a,place[b],b)});
  if(!found)break;const [a,to,b,from]=found as [number,number,number,number],by=heights[a]-(b<0?0:heights[b]);sums[from]-=by;sums[to]+=by;place[a]=to;if(b>=0)place[b]=from;
 }
 return {place,sums};
}
/** Cards of any height side by side, with no empty places between them: narrow ones fill the columns between the wide ones, too few of them share the whole width, a last few join those before, and what is left over is spread over the cards of a column. */
export function Packed({className,off,children}:{className:string;/** As they come, while someone arranges them. */off?:boolean;children:ReactNode}){
 const box=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const grid=box.current;if(!grid)return;const cards=[...grid.children] as HTMLElement[],bare=()=>{grid.classList.remove('pk-on');grid.style.gridTemplateColumns='';for(const card of cards){card.style.gridColumn='';card.style.gridRow=''}};
  if(off){bare();return}
  const pack=()=>{
   bare();const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length,gap=parseFloat(getComputedStyle(grid).columnGap)||16;if(columns<2||!cards.length||!grid.clientWidth)return;
   // Runs of narrow cards, each between two wide ones
   const runs:HTMLElement[][]=[[]];for(const card of cards)if(card.classList.contains('ho-wide'))runs.push([card],[]);else runs.at(-1)!.push(card);
   const wide=(run:HTMLElement[])=>!!run[0]?.classList.contains('ho-wide'),list=runs.filter(run=>run.length);
   const last=list.at(-1)!;if(!wide(last)&&last.length<columns){const before=list.slice(0,-1).findLast(run=>!wide(run)&&run.length>=columns);if(before){before.push(...last);list.pop()}}
   const parts=columns*(columns-1),across=(run:HTMLElement[])=>wide(run)?1:Math.min(columns,run.length);
   grid.style.gridTemplateColumns=`repeat(${parts},minmax(0,1fr))`;for(const run of list)for(const card of run)card.style.gridColumn=`span ${parts/across(run)}`;
   const heights=new Map(cards.map(card=>[card,Math.ceil(card.getBoundingClientRect().height)]));let top=1;const set:[HTMLElement,string,string][]=[];
   for(const run of list){
    const count=across(run),span=parts/count,own=run.map(card=>heights.get(card)!+gap),{place,sums}=share(own,count),end=Math.max(...sums);
    for(let column=0;column<count;column++){const mine=run.map((_,at)=>at).filter(at=>place[at]===column),spare=end-sums[column];let row=top;mine.forEach((at,n)=>{const more=Math.floor(spare*(n+1)/mine.length)-Math.floor(spare*n/mine.length),tall=own[at]+more;set.push([run[at],`${column*span+1} / span ${span}`,`${row} / span ${tall}`]);row+=tall})}
    top+=end;
   }
   grid.classList.add('pk-on');for(const [card,column,row] of set){card.style.gridColumn=column;card.style.gridRow=row}
  };
  // Again when the width changes, and when a card gets its figures: at once, before the screen is drawn, so no card is ever seen in a wrong place
  pack();
  const size=new ResizeObserver(pack),watch=()=>{size.disconnect();size.observe(grid.parentElement!);for(const part of grid.querySelectorAll('.ho-card>*'))size.observe(part)},change=new MutationObserver(()=>{watch();pack()});
  watch();change.observe(grid,{childList:true,subtree:true,characterData:true});
  return()=>{size.disconnect();change.disconnect()};
 });
 return <div ref={box} className={className}>{children}</div>
}
