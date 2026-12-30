// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
'use client';
import {useEffect,useRef,useState} from 'react';
import type * as Leaflet from 'leaflet';
import nigeria from '../lib/nigeria.json';
import 'leaflet/dist/leaflet.css';
import './map.css';

export type Place={name:string;lat:number;lng:number};
/** City centres, for the signs on the map. */
export const CITIES:Place[]=([['Lagos',6.5244,3.3792],['Port Harcourt',4.8156,7.0498],['Benin City',6.335,5.6037],['Kano',12.0022,8.592],['Jos',9.8965,8.8583],['Abuja',9.0765,7.3986],['Asaba',6.198,6.7319],['Ibadan',7.3775,3.947],['Ota',6.6926,3.2356],['Abeokuta',7.1475,3.3619],['Onitsha',6.1413,6.8029],['Aba',5.1066,7.3667],['Enugu',6.4584,7.5464],['Owerri',5.4836,7.0333],['Warri',5.5544,5.7932],['Calabar',4.9757,8.3417],['Uyo',5.0377,7.9128],['Kaduna',10.5105,7.4165],['Zaria',11.0855,7.7199],['Ilorin',8.4966,4.5421],['Akure',7.2571,5.2058],['Osogbo',7.7827,4.5418],['Makurdi',7.7322,8.5391],['Lokoja',7.8023,6.743],['Minna',9.6139,6.5569],['Bauchi',10.3158,9.8442],['Gombe',10.2897,11.1673],['Yola',9.2035,12.4954],['Maiduguri',11.8333,13.15],['Katsina',12.9908,7.6018],['Sokoto',13.0059,5.2476]] as [string,number,number][]).map(([name,lat,lng])=>({name,lat,lng}));
const away=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>Math.hypot((a.lat-b.lat)*111,(a.lng-b.lng)*111*Math.cos(a.lat*Math.PI/180));
/** The city somewhere belongs to: the nearest within 60 km, or its own area. */
export function cityOf(one:{area:string;lat:number;lng:number}):Place{
 const [near]=CITIES.map(city=>({city,far:away(one,city)})).sort((a,b)=>a.far-b.far);return near.far<=60?near.city:{name:one.area||'Elsewhere',lat:one.lat,lng:one.lng};
}
export const NIGERIA:[[number,number],[number,number]]=[[4.1,2.6],[13.95,14.7]];
export type Layer='street'|'satellite';
export type Lib=typeof Leaflet;
/** A map in a box, with its street or satellite picture. Without the internet the outline of the country still shows. */
export function useMap(layer:Layer,options:Leaflet.MapOptions={}){
 const box=useRef<HTMLDivElement>(null),[made,setMade]=useState<{L:Lib;map:Leaflet.Map}|null>(null),shown=useRef<Leaflet.Layer|null>(null);
 useEffect(()=>{let gone=false,map:Leaflet.Map|undefined,watch:ResizeObserver|undefined;import('leaflet').then(({default:L})=>{
  if(gone||!box.current)return;map=L.map(box.current,{zoomControl:false,zoomSnap:.25,minZoom:4,maxZoom:19,...options}).fitBounds(NIGERIA);L.control.zoom({position:'topright'}).addTo(map);map.attributionControl.setPrefix('');
  L.polygon((nigeria.outline as [number,number][]).map(([lng,lat])=>[lat,lng] as [number,number]),{color:'#6b8ea3',weight:1,fillColor:'#dfe8ec',fillOpacity:.12,interactive:false,pane:'tilePane'}).addTo(map);
  watch=new ResizeObserver(()=>map?.invalidateSize());watch.observe(box.current);setMade({L,map})});return()=>{gone=true;watch?.disconnect();map?.remove();setMade(null)}},[]);
 useEffect(()=>{if(!made)return;const {L,map}=made,esri='https://server.arcgisonline.com/ArcGIS/rest/services/',credit='Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community';
  // The map pictures are asked for with the address of this site only, as OpenStreetMap wants
  const next:Leaflet.Layer=layer==='street'?L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'}):L.layerGroup([L.tileLayer(esri+'World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:credit}),L.tileLayer(esri+'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19})]);
  next.addTo(map);shown.current=next;return()=>{next.remove()}},[made,layer]);
 return {box,made};
}
/** Where one customer is: a pin, moved with a click. */
export function Spot({lat,lng,onMove}:{lat:string;lng:string;onMove?:(lat:string,lng:string)=>void}){
 const {box,made}=useMap('street'),pin=useRef<Leaflet.Marker|null>(null),move=useRef(onMove);move.current=onMove;const first=useRef(true);
 useEffect(()=>{if(!made)return;const press=(event:Leaflet.LeafletMouseEvent)=>move.current?.(event.latlng.lat.toFixed(6),event.latlng.wrap().lng.toFixed(6));made.map.on('click',press);return()=>{made.map.off('click',press)}},[made]);
 useEffect(()=>{if(!made)return;const {L,map}=made,at:[number,number]=[Number(lat),Number(lng)];pin.current?.remove();pin.current=null;if(!lat||!lng||at.some(Number.isNaN)||Math.abs(at[0])>90||Math.abs(at[1])>180)return;
  pin.current=L.marker(at,{keyboard:false,icon:L.divIcon({className:'',iconSize:[0,0],html:'<span class="ma-dot" style="--dot:#0010d0"></span>'})}).addTo(map);if(first.current||!map.getBounds().contains(at))map.setView(at,Math.max(map.getZoom(),first.current?13:0));first.current=false},[made,lat,lng]);
 return <div ref={box} className="ma-spot" role="region" aria-label={onMove?'Map. Click where the customer is.':'Map of where the customer is'}/>;
}
