// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import flow from '../lib/kinds.json';
import {Table,type Button,type Column} from './parts';

type Row=Record<string,any>;
/** What else is written on a document: its key, its name, and how it is filled in. The server keeps the same list. */
export const MORE=flow.more as unknown as Record<string,[key:string,label:string,type?:string][]>;
/** The columns of the lines, in the order and the words people know them by. After the sign = stands the column of Tote that fills it. The others are worked out, or stay empty. */
const COLUMNS:Record<string,string>={
 quote:'Product|Description|Warranty|Insured|SAL=Unit|Quantity|STK|Gross price|Net price|Address|Ship site|Line amount - tax|Line amount + tax|Line type|Free=Sample|Order no.',
 order:'Product|Ship site|Ordered qty.|Sales rep 1|Gross price|Discount 1=Discount %|Net price',
 delivery:'Product|Description|SAL=Unit|Delivered qty.|SAL-STK conv.|STK|Insured|Return quantity|Order no.|Original document',
 invoice:'Product|Description|Percentage|SAL=Unit|Invoiced qty.|SAL-STK conv.|STK|Gross price|Net price|License plate number|Free=Sample',
 return:'Product|Description|SAL=Unit|Expected ret. qty.|Returned qty.|Return reason',
 request:'Product|Description|Receiving site|PUR quantity|Supplier|Company name',
 receipt:'Order|Line|Product|Description|Product type|Unit|Quantity|STK conversion|Disputed STK qty.|Close|Ship. closed|Currency|Matching tolerance|Mfg./subcon. order no.|Line type|Category',
};
/** Whether a document has a form of its own. */
export const formed=(kind:string)=>kind in COLUMNS;
/** The columns in the order of the form. What Tote has more of comes after them. */
export function arrange(kind:string,columns:Column<Row>[],worked:Record<string,(line:Row)=>string>):Column<Row>[]{
 if(!formed(kind))return columns;const used=new Set<Column<Row>>(),first=COLUMNS[kind].split('|').map((item):Column<Row>=>{
  const [label,from=label]=item.split('='),found=columns.find(one=>one.label===from);if(found){used.add(found);return {...found,label}}
  const show=worked[label]||(()=>'');return {label,right:/price|amount|conv|qty/i.test(label),show,title:show};
 });
 return [...first,...columns.filter(one=>!used.has(one))];
}
/** The buttons of a document, always there and in this order: off while it is not their turn. */
const BUTTONS:Record<string,string[]>={quote:['New Word document','Proforma','Order'],order:['Delivery'],delivery:['Validation','Invoice','Packing'],invoice:['Open items','Payment','Post'],request:['Order','Close'],receipt:['Additional info','Match results','Close receipt']};
export function ranked(kind:string,buttons:Button[]):Button[]{
 const names=BUTTONS[kind];if(!names)return buttons;
 return [...names.map(label=>buttons.find(one=>one.label===label)||{label,off:true,run:()=>{}}),...buttons.filter(one=>!names.includes(one.label))];
}
/** A table with its headings and nothing in it, for what Tote does not keep. */
export const Blank=({label,heads}:{label:string;heads:string[]})=><Table bare still label={label} rows={[{}]} empty="" columns={heads.map(head=>({label:head,show:()=>''}))}/>;
/** The printed page of a document, as a file that Word opens. */
export function saveWord(name:string){
 const page=document.querySelector('.pr');if(!page)return;const copy=page.cloneNode(true) as HTMLElement;copy.querySelectorAll('style,img').forEach(one=>one.remove());
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff<html><head><meta charset="utf-8"><style>body{font:10pt Arial}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px;text-align:left}</style></head><body>',copy.innerHTML,'</body></html>'],{type:'application/msword'}));
 link.download=name+'.doc';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
