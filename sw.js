/* HandiSpot | Project creator: Frida Viquez */
// Only cache the static app shell. Never cache API responses as "live" sensor results.
const CACHE_NAME='handispot-shell-v2';
const SHELL=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./data/spots.json','./icons/icon-192.png','./icons/icon-512.png','./icons/hs-logo.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('handispot-shell-')&&k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  const pathname=new URL(event.request.url).pathname;
  if(pathname.startsWith(new URL('api/',self.registration.scope).pathname))return;
  event.respondWith(fetch(event.request).then(resp=>{
    if(resp.ok&&SHELL.some(s=>new URL(s,self.registration.scope).pathname===pathname)){
      const clone=resp.clone();caches.open(CACHE_NAME).then(cache=>cache.put(event.request,clone));
    }return resp;
  }).catch(()=>caches.match(event.request).then(match=>match||(event.request.mode==='navigate'?caches.match('./index.html'):new Response('Offline',{status:503})))));
});
