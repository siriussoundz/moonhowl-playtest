'use strict';
const release='lantern-4a9f61d6bb581887';
const scope=self.registration.scope;
const prefix='moonhowl:'+scope+':';
const store=prefix+release;
const assets={
  "game.html": "9e9809f63a91907d110db1636cffc60f243fcaf77ee0b3aae8f252ef78ecc9e8",
  "heart.svg": "2648756bfc070f194e471808b39a7494cd7c93332716929fa6f358fce9d03a6f",
  "icon-180.png": "a6ec2024535df51f112c88adc37c7fcb272c76a02ce81253ddf00240ed6f86f7",
  "icon-192.png": "eaf151e94e31cbcd8606a7fb73cf8dc4869713005d6073519a1ce28694d598dc",
  "icon-512.png": "37257f27231b27b3ba7eccadc628f14c96bad679e66066af0ad7170373c3b032",
  "manifest.webmanifest": "9dde842fd52a65ba6f0b05d66c4a976f9a6ea43b6e37b777c25ef730a9510e74",
  "index.html": "77749a2967e0af3623b389c01c23168a9572fe039e70bff72c8ce70b21cd75aa"
};
const url=name=>new URL(name,scope).href;
const urls=new Map(Object.keys(assets).map(name=>[url(name),name]));
urls.set(scope,'index.html');
async function download(cache,name){
  const address=url(name);
  const response=await fetch(address,{cache:'no-store',credentials:'same-origin',redirect:'error'});
  const type=(response.headers.get('content-type')||'').toLowerCase().split(';')[0].trim();
  if(response.status!==200 || (name.endsWith('.html')&&type!=='text/html') ||
     (name.endsWith('.svg')&&type!=='image/svg+xml') ||
     (name.endsWith('.png')&&type!=='image/png') ||
     (name.endsWith('.webmanifest')&&!['application/manifest+json','application/json'].includes(type)))
     throw new Error('Check host response for '+name);
  const bytes=await response.arrayBuffer();
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  if(hex!==assets[name])throw new Error('Unexpected file content for '+name);
  // The body has been decoded. Do not store stale compression or transport headers.
  const headers=new Headers(response.headers);
  for(const field of ['vary','content-encoding','content-length','transfer-encoding','set-cookie','content-disposition'])headers.delete(field);
  headers.set('Content-Length',String(bytes.byteLength));
  await cache.put(address,new Response(bytes,{headers}));
}
async function complete(cache){
  for(const name of Object.keys(assets)){
    const entry=await cache.match(url(name));
    if(!entry || entry.status!==200)return false;
  }
  return true;
}
let inFlight;
function populate(){
  if(!inFlight)inFlight=(async()=>{
    const cache=await caches.open(store);
    for(const name of Object.keys(assets)){
      if(!await cache.match(url(name)))await download(cache,name);
    }
    if(!await complete(cache))throw new Error('Incomplete offline set');
  })().finally(()=>{inFlight=null});
  return inFlight;
}
self.addEventListener('install',event=>event.waitUntil(populate().then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith(prefix)&&name!==store)await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  const port=event.ports[0];
  if(!port||event.data?.release!==release||!['check','repair'].includes(event.data.action))return;
  event.waitUntil((async()=>{
    try{
      if(event.data.action==='repair')await populate();
      port.postMessage({release,complete:await complete(await caches.open(store))});
    }catch{port.postMessage({release,complete:false})}
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const requestURL=new URL(event.request.url);
  requestURL.hash='';requestURL.search='';
  const name=urls.get(requestURL.href);
  if(!name)return;
  event.respondWith((async()=>{
    try{
      const cache=await caches.open(store);
      const hit=await cache.match(url(name));
      if(hit)return hit;
    }catch{}
    try{return await fetch(event.request)}
    catch{return new Response('Moonhowl needs Wi-Fi to restore this file. Open the Home Screen icon online and try again.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
  })());
});
