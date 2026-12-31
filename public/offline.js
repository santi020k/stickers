// An opt-in fallback. Never cache arbitrary pages, searches or external requests.
const cacheName = 'stickers-offline-v1'
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

async function navigate(request, pathname) {
  const home = pathname.startsWith('/en/') ? '/en/' : '/'
  const saved = await caches.match(home, { cacheName })
  if (!saved) return fetch(request)
  try {
    if (self.navigator.onLine) return await fetch(request, { signal: AbortSignal.timeout(4000) })
  } catch {
    // A slow or disconnected network should still leave a way back to favorites.
  }
  if (pathname === home) return saved
  const spanish = home === '/'
  const title = spanish ? 'Esta página necesita conexión' : 'This page needs a connection'
  const link = spanish ? 'Ver mis favoritos' : 'Open my favorites'
  return new Response(
    `<!doctype html><html lang="${spanish ? 'es' : 'en'}"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
      <body style="background:#faf9f6;color:#211f25;font:1rem system-ui;text-align:center;padding:15vh 1rem">
      <main><h1>${title}</h1><a href="${home}#favorites">${link}</a></main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )
}

self.addEventListener('fetch', event => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin) return
  if (request.mode === 'navigate' && pathname.endsWith('/')) {
    event.respondWith(navigate(request, pathname))
    return
  }
  if (pathname.startsWith('/_astro/') || pathname === '/favicon.svg' || pathname.startsWith('/stickers/')) {
    event.respondWith(caches.match(pathname, { cacheName }).then(hit => hit ?? fetch(request)))
  } else if (pathname.startsWith('/thumbs/')) {
    // Reuse saved favorites immediately without waiting for a failed thumbnail request.
    const original = pathname.replace(/^\/thumbs\/\d+\//u, '/stickers/')
    event.respondWith(caches.match(original, { cacheName }).then(hit => hit ?? fetch(request)))
  }
})
