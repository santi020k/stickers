// An opt-in fallback. Never cache arbitrary pages, searches or external requests.
const cacheName = 'stickers-offline-v1'
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return
  if (request.mode === 'navigate' && (pathname === '/' || pathname === '/en/')) {
    event.respondWith(fetch(request).catch(() => caches.match(pathname, { cacheName })))
    return
  }
  if (pathname.startsWith('/_astro/') || pathname === '/favicon.svg' || pathname.startsWith('/stickers/')) {
    event.respondWith(caches.match(pathname, { cacheName }).then(hit => hit ?? fetch(request)))
  } else if (pathname.startsWith('/thumbs/')) {
    // Reuse the full-size favorite only when the usual small thumbnail is unavailable.
    const original = pathname.replace(/^\/thumbs\/\d+\//u, '/stickers/')
    event.respondWith(fetch(request).catch(() => caches.match(original, { cacheName })))
  }
})
