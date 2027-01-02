const version = 'seis3d-shell-112'
const files = ['./','./delta.js','./formats.js','./exchange.js','./h5wasm.js','./h5core.wasm','./containers.js','./zfp.wasm','./parquet.js','./THIRD_PARTY.txt','./studio.js','./proj4.js','./coordinates.js','./earth.js','./location.js','./interpret.js','./tie.js','./fault.js','./recovery.js','./cmp.js','./sps.js','./signal.js','./appearance.js','./index.html','./manifest.webmanifest','./icon192.png','./icon512.png','./LICENSE.txt']
self.addEventListener('install', e => e.waitUntil(
  caches.open(version).then(cache => cache.addAll(files)).then(() => self.skipWaiting())
))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  // Demo links differ only by fragment. Cache the same allowlisted shell.
  const url = new URL(e.request.url)
  url.hash = ''
  if (e.request.method !== 'GET' || !files.some(name => new URL(name,self.registration.scope).href === url.href)) return
  e.respondWith((async () => {
    const cache = await caches.open(version)
    try {
      const response = await fetch(e.request,{cache:'no-cache'})
      if (response.ok) {
        await cache.put(url.href,response.clone())
        return response
      }
      return await cache.match(url.href) || response
    } catch {
      return await cache.match(url.href) || Response.error()
    }
  })())
})
// Examine only the current application cache. Never enumerate user datasets.
self.addEventListener('message',event=>{
 const port=event.ports[0]
 if(event.data?.type!=='shell-check'||!port)return
 event.waitUntil((async()=>{
  try{
   if(event.data.release!=='4.64.0')throw Error('Version changed. Save edits and reopen Seis3D.')
   const cache=await caches.open(version)
   async function missingFiles(){
    const present=new Set((await cache.keys()).map(r=>r.url))
    return files.filter(name=>!present.has(new URL(name,self.registration.scope).href))
   }
   let missing=await missingFiles()
   if(event.data.restore&&missing.length){
    try{await cache.addAll(missing.map(url=>new Request(url,{cache:'reload'})))}
    catch{throw Error('Restore failed. Reconnect and check files again.')}
    missing=await missingFiles()
   }
   port.postMessage({total:files.length,missing:missing.length})
  }catch(e){port.postMessage({error:e.message})}
 })())
})
