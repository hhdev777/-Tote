// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Shows notifications when Tote is closed. The message that wakes it has no content: it asks Tote what is new, with the key this device got (app/device.tsx).
const ask=async(action,more)=>{
 const kept=await (await caches.open('tote-device')).match('/device-key');if(!kept)throw new Error('No key');
 const answer=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...more,action,key:await kept.text()})});if(!answer.ok)throw new Error(String(answer.status));return answer.json();
};
const show=(one,quiet)=>self.registration.showNotification(one.title,{body:one.body,tag:one.item,icon:'/assets/tote-192.png',badge:'/assets/tote-192.png',silent:quiet,data:{item:one.item,query:one.query},
 actions:/^(e\d+|n:.+)$/.test(one.item)?[{action:'snooze',title:'Snooze 1 hour'},...(one.item==='n:signs'?[]:[{action:'clear',title:'Clear'}])]:[]});
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>event.waitUntil((async()=>{
 // Phones stop the messages of an app that shows nothing, so there is always something to see
 try{const {again,notices}=await ask('device.read');if(notices.length){for(const one of notices)await show(one,again);return}}catch{}
 await show({item:'open',title:'Tote',body:'Something is new. Open Tote to see it.',query:''},false);
})()));
self.addEventListener('notificationclick',event=>{
 const {item,query}=event.notification.data;event.notification.close();
 if(event.action)return event.waitUntil(ask('device.do',{what:event.action,item}).catch(()=>{}));
 event.waitUntil((async()=>{const open=(await self.clients.matchAll({type:'window',includeUncontrolled:true}))[0],place='/'+query;if(open){await open.focus();if(open.navigate&&query)await open.navigate(place).catch(()=>{})}else await self.clients.openWindow(place)})());
});
