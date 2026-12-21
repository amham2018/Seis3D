const version = 'seis3d-shell-19'
const files = ['./','./formats.js','./zfp.wasm','./parquet.js','./THIRD_PARTY.txt','./studio.js','./proj4.js','./coordinates.js','./earth.js','./location.js','./interpret.js','./appearance.js','./index.html','./manifest.webmanifest','./icon192.png','./icon512.png','./LICENSE.txt']
self.addEventListener('install', e => e.waitUntil(
  caches.open(version).then(cache => cache.addAll(files)).then(() => self.skipWaiting())
))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !files.some(name => new URL(name,self.registration.scope).href === e.request.url)) return
  e.respondWith((async () => {
    const cache = await caches.open(version)
    try {
      const response = await fetch(e.request,{cache:'no-cache'})
      if (response.ok) {
        await cache.put(e.request,response.clone())
        return response
      }
      return await cache.match(e.request) || response
    } catch {
      return await cache.match(e.request) || Response.error()
    }
  })())
})
