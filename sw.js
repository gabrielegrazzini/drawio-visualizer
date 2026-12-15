const prefix = 'folio-' + self.registration.scope + '-'
const cacheName = prefix + '06e16e168b7719fb'
const files = [
  './',
  'index.html',
  'manifest.webmanifest',
  'style.css',
  'app.js',
  'reader.js',
  'document.js',
  'images.js',
  'worker.js',
  'sheets.svg',
  'icon.svg',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'vendor/manrope.ttf',
  'vendor/viewer.js',
  ...['flow', 'cloud', 'map'].flatMap((id) => [id + '.drawio', id + '.webp']),
]
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      await cache.addAll(files.map((path) => new Request(path, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET' && new URL(event.request.url).origin === location.origin)
    event.respondWith(
      caches
        .open(cacheName)
        .then((cache) => cache.match(event.request))
        .then((hit) => hit || fetch(event.request)),
    )
})
