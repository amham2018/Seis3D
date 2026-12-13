const version='seis3d-shell-1'
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(['./index.html','./manifest.webmanifest','./icon192.png','./icon512.png']))))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET')e.respondWith(caches.open(version).then(async c=>{try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok&&e.request.url.startsWith(self.registration.scope))await c.put(e.request,r.clone());return r}catch(err){return (await c.match(e.request))||c.match('./index.html')}}))
})
