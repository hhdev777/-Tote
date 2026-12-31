// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Notifications on this phone or computer: asks the browser for them, and gives its address to Tote (public/sw.js shows them).
import {api} from './api';

const phone=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
/** Why this browser cannot show them, or nothing when it can. */
export function hindrance():string{
 if(!isSecureContext)return 'Open Tote at its internet address (https) to turn them on for this device.';
 if(phone()&&!matchMedia('(display-mode: standalone)').matches)return 'On an iPhone or iPad: press Share, then Add to Home Screen. Open Tote from the new icon, and turn them on there.';
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return 'This browser cannot show notifications.';
 if(Notification.permission==='denied')return 'This browser blocks notifications from Tote. Allow them in its settings for this site.';
 return '';
}
const name=()=>{const agent=navigator.userAgent,on=/iPhone/.test(agent)?'iPhone':phone()?'iPad':/Android/.test(agent)?'Android':/Windows/.test(agent)?'Windows':/Mac/.test(agent)?'Mac':'Computer',by=/Edg\//.test(agent)?'Edge':/Firefox/.test(agent)?'Firefox':/Chrome/.test(agent)?'Chrome':'Safari';return `${on}, ${by}`};
const mine=async()=>'serviceWorker' in navigator?(await (await navigator.serviceWorker.getRegistration('/'))?.pushManager?.getSubscription())||null:null;
export const isOn=async()=>!!await mine()&&!!await (await caches.open('tote-device')).match('/device-key');
export async function turnOn(publicKey:string){
 if(await Notification.requestPermission()!=='granted')throw new Error('The browser was not allowed to show notifications.');
 await navigator.serviceWorker.register('/sw.js');const ready=await navigator.serviceWorker.ready,old=await ready.pushManager.getSubscription();if(old)await old.unsubscribe();
 const made=await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey}),got=await api('device.add',{endpoint:made.endpoint,name:name()});
 await (await caches.open('tote-device')).put('/device-key',new Response(got.key));return got;
}
/** Ends them on this device, also when someone signs out: the next person here may be someone else. */
export async function turnOff(){const found=await mine().catch(()=>null);await caches.delete('tote-device');if(!found)return null;const got=await api('device.remove',{endpoint:found.endpoint});await found.unsubscribe();return got}
export const forget=()=>'caches' in globalThis?turnOff().then(()=>{},()=>{}):Promise.resolve();
