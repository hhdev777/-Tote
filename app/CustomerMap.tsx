// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {Fragment,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type * as Leaflet from 'leaflet';
import {api,saveCsv,useLoad,useSave,useSession} from './api';
import {full,percent,short,useTip} from './charts';
import {crumbsOf} from './menu';
import {Currency,useMoney} from './Money';
import {useViews} from './Overview';
import {Message,Page} from './parts';
import {CITIES,cityOf,type Layer,NIGERIA,type Place,useMap} from './places';
import {addDays,addMonths,Drill,type Look,Meter,monthStart,net,now,plural,spanText,useFigures,yearStart} from './sales';
import {Maximize,Minimize,X} from './ToteIcons';

type Customer={code:string;name:string;active:boolean;area:string;rep:string;lat:string;lng:string;site:string;last?:string};
type Band='strong'|'steady'|'weak'|'none';
type Dot=Customer&{city:Place;at:[number,number];sales:number;band:Band;rank:number;cityRank:number;share:number;cityShare:number};
type City=Place&{dots:Dot[];sales:number;missing:Customer[]};
export const BANDS:Record<Band,[string,string]>={strong:['Strong','#0b8a3e'],steady:['Steady','#d98a00'],weak:['Weak','#d92626'],none:['No sales','#7a7a7a']};
const SPANS:[string,string,(today:string)=>string][]=[['month','This month',monthStart],['year','This year',yearStart],['m12','Last 12 months',today=>addMonths(monthStart(today),-11)],['m30','Last 30 months',today=>addMonths(monthStart(today),-29)]];
const SPLIT=8.5,clean=(text:string)=>text.replace(/[&<>"']/g,letter=>`&#${letter.charCodeAt(0)};`);

/** Every active customer: those with a place as dots by city, the others apart. Bands are thirds of those who bought. */
function useCustomers(from:string,to:string){
 const list=useLoad<{customers:Customer[]}>('customers.map'),{can}=useSession(),may=can('invoices.view')||can('ceo.view')||can('margins.view'),sold=useFigures(may?[{from,to,by:'customer'}]:null);
 const data=useMemo(()=>{
  if(!list.data||may&&!sold.results)return null;const sales=new Map((sold.results?.[0].rows||[]).map(row=>[row.key,net(row.now)])),all=list.data.customers.filter(one=>one.active),of=(one:Customer)=>sales.get(one.code)||0;
  const ranked=all.filter(one=>of(one)>0).sort((a,b)=>of(b)-of(a)),rank=new Map(ranked.map((one,at)=>[one.code,at+1])),total=ranked.reduce((sum,one)=>sum+of(one),0),third=Math.ceil(ranked.length/3);
  const band=(code:string):Band=>{const at=rank.get(code);return !at?'none':at<=third?'strong':at<=third*2?'steady':'weak'},cities=new Map<string,City>(),dots:Dot[]=[],missing:Customer[]=[];
  for(const one of all){
   if(!one.lat||!one.lng){missing.push(one);continue}const at:[number,number]=[Number(one.lat),Number(one.lng)],city=cityOf({area:one.area,lat:at[0],lng:at[1]}),dot:Dot={...one,city,at,sales:of(one),band:band(one.code),rank:rank.get(one.code)||0,cityRank:0,share:total>0?of(one)/total:0,cityShare:0};
   dots.push(dot);if(!cities.has(city.name))cities.set(city.name,{...city,dots:[],sales:0,missing:[]});const held=cities.get(city.name)!;held.dots.push(dot);held.sales+=dot.sales}
  for(const city of cities.values()){city.dots.sort((a,b)=>b.sales-a.sales||(a.name<b.name?-1:1));city.dots.forEach((dot,at)=>{dot.cityRank=dot.sales>0?at+1:0;dot.cityShare=city.sales>0?dot.sales/city.sales:0});city.missing=missing.filter(one=>one.area.toLowerCase()===city.name.toLowerCase())}
  return {dots,missing,cities:[...cities.values()].sort((a,b)=>b.dots.length-a.dots.length||b.sales-a.sales),total,count:all.length,sales:of}},[list.data,sold.results,may]);
 return {data,busy:sold.busy,error:list.error||sold.error,load:()=>{list.load();sold.load()}};
}
type Data=NonNullable<ReturnType<typeof useCustomers>['data']>;

function useDots(made:ReturnType<typeof useMap>['made'],data:Data|null,picked:string,setPicked:(city:string)=>void,code:string,site:(code:string)=>string,onOpen:(dot:Dot)=>void,onMenu:(dot:Dot,x:number,y:number)=>void){
 const acts=useRef({setPicked,onOpen,onMenu});acts.current={setPicked,onOpen,onMenu};const open=useRef(picked);open.current=picked;const arrange=useRef(()=>{});
 useEffect(()=>{
  if(!made||!data)return;const {L,map}=made,group=L.layerGroup().addTo(map),card=document.createElement('div');card.className='ma-card';document.body.append(card);
  const hide=()=>card.classList.remove('ma-on'),float=(event:MouseEvent)=>{const {width,height}=card.getBoundingClientRect();card.style.left=Math.max(8,event.clientX+18+width>innerWidth-8?event.clientX-width-18:event.clientX+18)+'px';card.style.top=Math.max(8,Math.min(event.clientY-height/2,innerHeight-height-8))+'px'};
  const hover=(marker:Leaflet.Marker,html:string)=>{marker.on('mouseover mousemove',event=>{const mouse=(event as Leaflet.LeafletMouseEvent).originalEvent;if(event.type==='mouseover'){card.innerHTML=html;card.classList.add('ma-on')}float(mouse)});marker.on('mouseout',hide)};
  const bar=(label:string,part:number)=>`<div class="ma-bar"><span>${label}</span><b>${percent(part*100)}</b><u><s style="width:${Math.min(100,part*100)}%"></s></u></div>`,icon=(html:string)=>L.divIcon({className:'',iconSize:[0,0],html}),key=(marker:Leaflet.Marker,label:string)=>{const element=marker.getElement();element?.setAttribute('aria-label',label)};
  const dots=data.dots.map(dot=>{const [word,color]=BANDS[dot.band],marker=L.marker(dot.at,{riseOnHover:true,title:'',icon:icon(`<span class="ma-dot" style="--dot:${color}">${dot.rank?`<em>#${dot.rank} · ${clean(dot.city.name)} #${dot.cityRank}</em>`:''}</span>`)});
   hover(marker,`<h3>${clean(dot.name)}</h3><p>${[dot.area||dot.city.name,dot.site&&site(dot.site),dot.rep].filter(Boolean).map(clean).join(' · ')}</p><p class="ma-sum"><b>${short(dot.sales)}</b> ${code} <i style="background:${color}"></i>${word}</p>${dot.rank?`<p>#${dot.rank} of all customers, #${dot.cityRank} of ${dot.city.name===dot.area?clean(dot.area):clean(dot.city.name)}</p>${bar('Of all sales',dot.share)}${bar(`Of ${clean(dot.city.name)}`,dot.cityShare)}`:'<p>Nothing bought in this period</p>'}`);
   marker.on('click',()=>{hide();acts.current.onOpen(dot)});marker.on('contextmenu',event=>{hide();event.originalEvent.preventDefault();acts.current.onMenu(dot,event.originalEvent.clientX,event.originalEvent.clientY)});marker.on('add',()=>key(marker,`${dot.name}: ${full(dot.sales)} ${code}, ${word}`));return {dot,marker}});
  const largest=data.cities[0]?.dots.length||1,signs=data.cities.map((city,at)=>{const size=Math.round(24+22*Math.sqrt(city.dots.length/largest)),marker=L.marker([city.lat,city.lng],{riseOnHover:true,icon:icon(`<span class="ma-city" style="--size:${size}px">${city.dots.length}</span>`)}),place=[...data.cities].sort((a,b)=>b.sales-a.sales).indexOf(city)+1,many=(band:Band)=>city.dots.filter(dot=>dot.band===band).length;
   hover(marker,`<h3>${clean(city.name)}</h3><p>${plural(city.dots.length,'customer','customers')}${city.missing.length?`, ${city.missing.length} without a location`:''}</p><p class="ma-sum"><b>${short(city.sales)}</b> ${code}</p>${city.sales>0?`<p>#${place} of ${plural(data.cities.length,'city','cities')}</p>${bar('Of all sales',data.total>0?city.sales/data.total:0)}`:''}<p class="ma-bands">${(Object.keys(BANDS) as Band[]).filter(many).map(band=>`<span><i style="background:${BANDS[band][1]}"></i>${many(band)} ${BANDS[band][0].toLowerCase()}</span>`).join('')}</p>${city.dots.slice(0,3).filter(dot=>dot.sales>0).map((dot,n)=>`<div class="ma-top"><span>${n+1}. ${clean(dot.name)}</span><b>${short(dot.sales)}</b></div>`).join('')}`);
   marker.on('click',()=>{hide();acts.current.setPicked(city.name);if(open.current===city.name)fly(city)});marker.on('add',()=>key(marker,`${city.name}: ${plural(city.dots.length,'customer','customers')}`));return {city,marker}});
  const fly=(city:City)=>city.dots.length>1?map.flyToBounds(L.latLngBounds(city.dots.map(dot=>dot.at)).pad(.25),{duration:.7,maxZoom:13}):map.flyTo(city.dots[0].at,12,{duration:.7});
  // Far away there are only signs; near, the dots of the city that is open
  const place=()=>{hide();const near=map.getZoom()>=SPLIT;for(const {dot,marker} of dots){const on=near&&dot.city.name===open.current;if(on)group.addLayer(marker);else group.removeLayer(marker)}for(const {city,marker} of signs){const on=!(near&&city.name===open.current);if(on)group.addLayer(marker);else group.removeLayer(marker)}};
  arrange.current=()=>{place();const city=data.cities.find(one=>one.name===open.current);if(city)fly(city);else map.flyToBounds(NIGERIA,{duration:.6})};
  place();map.on('zoomend',place);map.on('zoomstart movestart',hide);return()=>{map.off('zoomend',place);map.off('zoomstart movestart',hide);group.remove();card.remove()}},[made,data,code]);
 const first=useRef(true);useEffect(()=>{if(first.current){first.current=false;return}arrange.current()},[picked]);
}

/** The customers on a map, with their list beside it. */
export function MapView({height}:{height?:number}){
 const {boot,can,go}=useSession(),money=useMoney(),kept=(boot.prefs?.map||{}) as {layer?:Layer;span?:string;tall?:number},[layer,setLayer]=useState<Layer>(kept.layer||'street'),[span,setSpan]=useState(kept.span||'m30'),[dates,setDates]=useState({from:addDays(now(),-30),to:now()}),[big,setBig]=useState(false),[picked,setPicked]=useState(''),[tab,setTab]=useState<'on'|'missing'>('on'),[look,setLook]=useState<Look|null>(null),[menu,setMenu]=useState<{dot:Dot;x:number;y:number}|null>(null),[tip,tell]=useTip(),[load,setLoad]=useState(false);
 const to=span==='own'?dates.to:now(),from=span==='own'?dates.from:SPANS.find(one=>one[0]===span)![2](to),{data,busy,error,load:again}=useCustomers(from<=to?from:to,to),{box,made}=useMap(layer),sites=new Map(boot.sites!.map(one=>[one.code,one.name])),site=(code:string)=>sites.get(code)||code;
 const keep=(next:object)=>{api('prefs.save',{key:'map',value:{layer,span:span==='own'?'m30':span,...next}}).catch(()=>{})},years=(date:string)=>addMonths(date,-12),stats=(dot:Customer)=>setLook({title:dot.name,from,to,cfrom:years(from),cto:years(to),filters:{customer:[dot.code]},tab:'time'}),show=useCallback((dot:Dot)=>go(can('customers.view')?'CUSTOMER_HUB':'OVERVIEW',can('customers.view')?{number:dot.code}:{}),[go,can]);
 useDots(made,data,picked,setPicked,money.code,site,show,(dot,x,y)=>setMenu({dot,x,y}));
 useEffect(()=>{if(!big)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setBig(false)};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[big]);
 useEffect(()=>{if(!menu)return;const away=(event:Event)=>{if(event instanceof KeyboardEvent&&event.key!=='Escape')return;if(event.type==='pointerdown'&&(event.target as Element).closest?.('.ma-menu'))return;setMenu(null)};addEventListener('pointerdown',away);addEventListener('keydown',away);addEventListener('wheel',away);return()=>{removeEventListener('pointerdown',away);removeEventListener('keydown',away);removeEventListener('wheel',away)}},[menu]);
 const city=data?.cities.find(one=>one.name===picked),row=(one:Customer,band?:Band)=><li key={one.code}><i style={{background:band?BANDS[band][1]:'transparent',borderColor:band?'transparent':'#b3261e'}} title={band?BANDS[band][0]:'Without location'}/><button type="button" title={one.name} onClick={()=>go(band||!can('customers.modify')?'CUSTOMER_HUB':'CUSTOMERS',{number:one.code})}>{one.name}</button><b>{short(data!.sales(one))}</b></li>;
 const branches=data?[...Map.groupBy(data.missing,one=>one.site?site(one.site):'No sales yet')].sort((a,b)=>b[1].length-a[1].length):[];
 return <div className={'ma'+(big?' ma-big':'')}>
  <div className="ma-bar-top"><div className="ho-tabs" role="group" aria-label="Sales period">{SPANS.map(([key,label])=><button type="button" key={key} aria-pressed={span===key} onClick={()=>{setSpan(key);keep({span:key})}}>{label}</button>)}<button type="button" aria-pressed={span==='own'} onClick={()=>setSpan('own')}>Dates</button></div>
   {span==='own'&&<div className="sa-dates"><input type="date" aria-label="From" value={dates.from} max={dates.to} onChange={event=>event.target.value&&setDates({...dates,from:event.target.value})}/><span>to</span><input type="date" aria-label="To" value={dates.to} min={dates.from} onChange={event=>event.target.value&&setDates({...dates,to:event.target.value})}/></div>}
   {can('customers.modify')&&<button type="button" className="sx-pill" onClick={()=>setLoad(!load)}>Load locations</button>}</div>
  {error&&<Message bad>{error}</Message>}{load&&<Load missing={data?.missing||[]} onDone={()=>{setLoad(false);again()}} onClose={()=>setLoad(false)}/>}
  <div className="ma-parts" style={height&&!big?{'--tall':height+'px'} as React.CSSProperties:undefined}><div className="ma-frame"><div ref={box} className="ma-map" role="region" aria-label={data?`Map of Nigeria with ${data.dots.length} of ${data.count} active customers`:'Map of Nigeria'} aria-busy={busy}/>
    <div className="ma-tools"><div role="group" aria-label="Map type">{(['street','satellite'] as Layer[]).map(one=><button type="button" key={one} aria-pressed={layer===one} onClick={()=>{setLayer(one);keep({layer:one})}}>{one==='street'?'Street':'Satellite'}</button>)}</div><button type="button" aria-label={big?'Leave full screen':'Full screen'} title={big?'Leave full screen':'Full screen'} onClick={()=>setBig(!big)}>{big?<Minimize size={16}/>:<Maximize size={16}/>}</button></div>
    <div className="ma-legend">{(Object.keys(BANDS) as Band[]).map(band=><span key={band}><i style={{background:BANDS[band][1]}}/>{BANDS[band][0]}</span>)}</div></div>
   <div className="ma-side">{!data?<p className="cw-note">{error?'':'Loading…'}</p>:city?<><header><b>{city.name}</b><button type="button" className="sa-x" aria-label="Back to all of Nigeria" onClick={()=>setPicked('')}><X size={14}/></button></header><p className="cw-note">{`${city.dots.length} on the map${city.missing.length?`, ${city.missing.length} without a location`:''}. Sales ${short(city.sales)} ${money.code}`}</p><ul>{city.dots.map(dot=>row(dot,dot.band))}{city.missing.length>0&&<li className="ma-word">Without location <small>{city.missing.length}</small></li>}{city.missing.map(one=>row(one))}</ul></>
    :<><div className="ho-tabs" role="group" aria-label="Customers beside the map"><button type="button" aria-pressed={tab==='on'} onClick={()=>setTab('on')}>{`On the map ${data.dots.length}`}</button><button type="button" aria-pressed={tab==='missing'} onClick={()=>setTab('missing')}>{`Without location ${data.missing.length}`}</button></div>
     {tab==='on'?data.cities.length?<ul>{data.cities.map(one=><li key={one.name} className="ma-place"><button type="button" onClick={()=>setPicked(one.name)}><span>{one.name}</span><b>{one.dots.length}</b><Meter part={one.dots.length/data.cities[0].dots.length}/></button></li>)}</ul>:<p className="cw-note">No customer has a location yet.</p>:branches.length?<ul>{branches.map(([name,list])=><Fragment key={name}><li className="ma-word">{name} <small>{list.length}</small></li>{list.map(one=>row(one))}</Fragment>)}</ul>:<p className="cw-note">Every active customer is on the map.</p>}</>}
    {data&&<footer>{tab==='on'||city?`${data.dots.length} of ${plural(data.count,'active customer','active customers')} on the map. ${spanText(from,to)}.`:'Open a customer and click its place on the map, or load a list.'}</footer>}</div></div>
  {menu&&<div className="ma-menu" role="menu" aria-label={menu.dot.name} style={{left:Math.min(menu.x,innerWidth-228),top:Math.min(menu.y,innerHeight-196)}}><b title={menu.dot.name}>{menu.dot.name}</b>{([['Statistics',()=>stats(menu.dot)],...(can('customers.view')?[['Customer account inquiry',()=>go('CUSTOMER_HUB',{number:menu.dot.code})],['Customer profile',()=>go('CUSTOMERS',{number:menu.dot.code})]]:[]),...(can('statements.view')?[['Statement',()=>go('STATEMENT',{customer:menu.dot.code})]]:[])] as [string,()=>void][]).map(([label,run])=><button type="button" role="menuitem" key={label} onClick={()=>{setMenu(null);run()}}>{label}</button>)}</div>}
  {look&&<Drill look={look} tell={tell} onClose={()=>setLook(null)}/>}{tip}</div>
}
/** A list of places, pasted or from a file: code, latitude, longitude, and the area and sales rep if one has them. */
function Load({missing,onDone,onClose}:{missing:Customer[];onDone:()=>void;onClose:()=>void}){
 const [text,setText]=useState(''),{error,busy,save,setError}=useSave();
 const send=()=>save(async()=>{
  const lines=text.replace(/^\ufeff/,'').split(/\r?\n/).filter(line=>line.trim()),mark=['\t',';',','].find(one=>lines[0]?.includes(one))||',',cut=(line:string)=>{const cells:string[]=[];let cell='',quoted=false;for(let at=0;at<line.length;at++){const letter=line[at];if(quoted&&letter==='"'&&line[at+1]==='"'){cell+='"';at++}else if(letter==='"')quoted=!quoted;else if(letter===mark&&!quoted){cells.push(cell);cell=''}else cell+=letter}return [...cells,cell].map(one=>one.trim())};
  const heads=cut(lines[0]||'').map(one=>one.toLowerCase()),find=(...names:string[])=>heads.findIndex(one=>names.includes(one)),at={code:find('code','customer','customer code'),lat:find('lat','latitude'),lng:find('lng','lon','long','longitude'),area:find('area','city'),rep:find('rep','sales rep')};
  if(at.code<0||at.lat<0||at.lng<0)throw new Error('The first line must name the columns: Code, Latitude, Longitude, and Area and Sales rep if you have them');
  const rows=lines.slice(1).map(cut).filter(cells=>cells[at.lat]||cells[at.lng]).map(cells=>({code:cells[at.code]||'',lat:cells[at.lat]||'',lng:cells[at.lng]||'',...(at.area>=0&&cells[at.area]?{area:cells[at.area]}:{}),...(at.rep>=0&&cells[at.rep]?{rep:cells[at.rep]}:{})}));if(!rows.length)throw new Error('No line has a latitude and a longitude');await api('customers.places',{rows});onDone()});
 return <section className="ho-card ma-load"><header><h2>Load locations</h2><button type="button" className="sa-x" aria-label="Close" onClick={onClose}><X size={14}/></button></header><p className="cw-note">Paste a list or choose a file. Its first line names the columns: Code, Latitude, Longitude, Area, Sales rep. Only customers that exist are changed, and a mistake in one line keeps the whole list out.</p>{error&&<Message bad>{error}</Message>}
  <textarea aria-label="List of locations" value={text} placeholder={'Code,Latitude,Longitude,Area,Sales rep\nC-001,6.6018,3.3515,Ikeja,'} onChange={event=>{setText(event.target.value);setError('')}}/>
  <div className="cw-row"><label className="sx-pill ma-file">Choose a file<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={event=>{const file=event.target.files?.[0];event.target.value='';file?.text().then(setText)}}/></label><button type="button" className="sx-pill" onClick={()=>saveCsv('Customers without location',[['Code','Name','Latitude','Longitude','Area','Sales rep'],...missing.map(one=>[one.code,one.name,'','',one.area,one.rep])])}>Download who is missing</button><button type="button" className="sx-pill cw-main" disabled={!text.trim()||busy} onClick={send}>Load the list</button></div></section>
}
export default function CustomerMap(){const [again,setAgain]=useState(0),views=useViews('MAP');return <Page crumbs={crumbsOf('MAP')} title="Customer map" closes views={views.length>1?views:undefined} rail={{Refresh:()=>setAgain(again+1)}}><div className="ho"><div className="ho-top"><p>Every customer with a location, by what it bought.</p><Currency/></div><MapView key={again} height={620}/></div></Page>}
export const cityNames=CITIES.map(city=>city.name);
