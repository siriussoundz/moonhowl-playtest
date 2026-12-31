'use strict';
const release='lantern-1665c3881c178370';
const scope=self.registration.scope;
const prefix='moonhowl:'+scope+':';
const store=prefix+release;
const assets={
  "game.html": "8515195ed8fef2a47aeb9d8910e902d6f470eba8133ad85404c50f64b0c8926d",
  "heart.svg": "b249b20be8497b1571fba7cda9f60b7c353d4a2ad132f9dfd1ede388179d3641",
  "icon-180.png": "24fa0804af60e81ab791a36749daaea6f84e337fbd944ac3020a1c14cb28cd2b",
  "icon-192.png": "3ae998e028c85f3b29d1298b54c8fc635f7c470869e8bb86fc1e7bc1c5c6edaa",
  "icon-512.png": "e68ad07f4e16fce238e351207016da20dd606fb276ee3984dd682bacdea113ab",
  "manifest.webmanifest": "9dde842fd52a65ba6f0b05d66c4a976f9a6ea43b6e37b777c25ef730a9510e74",
  "index.html": "cf11eb3ec3133776eff6998f1f9803f2aa5a0ebd500d1b2b52924f69bc28688b"
};
const url=name=>new URL(name,scope).href;
const urls=new Map(Object.keys(assets).map(name=>[url(name),name]));
urls.set(scope,'index.html');
async function assemble(base){
 const parts=await Promise.all(Array.from({length:11},async (_,i)=>{
   const res=await fetch(new URL('mh-1665c388-'+String(i).padStart(2,'0')+'.bin',base).href,{cache:'no-store',credentials:'same-origin',redirect:'error'});
   if(res.status!==200)throw Error('Missing game part');
   return res.blob();
 }));
 return new Response(new Blob(parts,{type:'text/html'}),{headers:{'Content-Type':'text/html; charset=utf-8'}});
}

async function download(cache,name){
  const address=url(name);
  const response=name==='game.html'?await assemble(scope):await fetch(address,{cache:'no-store',credentials:'same-origin',redirect:'error'});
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
