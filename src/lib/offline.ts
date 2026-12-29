const cacheName = 'stickers-offline-v1'
const preference = 'santi020k.stickers.offline.v1'
const worker = '/offline.js'

function enabled() {
  try {
    return localStorage.getItem(preference) === 'yes'
  } catch {
    return false
  }
}

async function removeCopies() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  const url = new URL(worker, location.origin).href
  if (
    registration &&
    [registration.active, registration.waiting, registration.installing].some(item => item?.scriptURL === url)
  ) {
    await registration.unregister()
  }
  await caches.delete(cacheName)
}

// Use the resources the gallery actually loads. Lumen also builds hundreds of
// optional modules that never appear here. Include the lazy custom pack exporter.
async function galleryAssets() {
  await Promise.all([import('fflate'), import('@santi020k/lumen-core/qr-code')])
  const urls = [
    ...Array.from(document.scripts, script => script.src),
    ...Array.from(document.styleSheets, sheet => sheet.href),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]'), link => link.href),
    ...performance.getEntriesByType('resource').map(entry => entry.name)
  ]
  const assets = new Set(['/', '/en/', '/favicon.svg'])
  for (const url of urls) {
    if (!url?.startsWith(`${location.origin}/_astro/`)) continue
    assets.add(new URL(url).pathname)
  }
  return assets
}

async function saveCopies(ids: Set<string>, home: boolean) {
  if (!(await navigator.serviceWorker.getRegistration('/'))) await navigator.serviceWorker.register(worker)
  await navigator.serviceWorker.ready
  const cache = await caches.open(cacheName)
  const paths = (await cache.keys()).map(request => new URL(request.url).pathname)
  const wanted = new Set([...ids].filter(id => /^[a-z0-9-]+$/u.test(id)).map(id => `/stickers/${id}.webp`))
  const removed = paths.filter(path => path.startsWith('/stickers/') && !wanted.has(path))
  await Promise.all(removed.map(path => cache.delete(path)))

  // Only the home pages load all the collection controls. A pack page may
  // synchronize favorites but must never replace the gallery assets.
  const current = paths.includes(new URL(import.meta.url).pathname) && paths.includes('/') && paths.includes('/en/')
  if (home && !current) {
    const shell = await galleryAssets()
    await cache.addAll([...shell])
    const stale = paths.filter(path => path.startsWith('/_astro/') && !shell.has(path))
    await Promise.all(stale.map(path => cache.delete(path)))
  }
  const missing = [...wanted].filter(path => !paths.includes(path))
  await Array.fromAsync({ length: Math.ceil(missing.length / 6) }, (_, index) =>
    cache.addAll(missing.slice(index * 6, index * 6 + 6))
  )
}

// Serialize changes so removing a favorite during a download cannot leave a stale copy.
export function setupOffline(saved: Set<string>) {
  const panel = document.querySelector<HTMLElement>('#offline')
  const toggle = document.querySelector<HTMLInputElement>('#keep-offline')
  const status = document.querySelector<HTMLOutputElement>('#offline-status')
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return
  // Keep resources for the lazy exporter and QR encoder discoverable even
  // after scrolling through the entire gallery of thumbnails.
  if (panel) performance.setResourceTimingBufferSize?.(1000)
  let ids = saved
  let pending = Promise.resolve()
  function update(next: Set<string>, remove = false) {
    ids = next
    if (!enabled() && !remove) return
    if (status) status.value = status.dataset.busy ?? ''
    pending = pending.then(async () => {
      try {
        const keep = enabled()
        if (keep) await saveCopies(ids, Boolean(panel))
        else await removeCopies()
        if (status) status.value = (keep ? status.dataset.ready : status.dataset.removed) ?? ''
      } catch {
        if (status) status.value = status.dataset.failed ?? ''
      }
    })
  }
  if (panel && toggle && status) {
    panel.hidden = false
    toggle.checked = enabled()
    toggle.addEventListener('change', () => {
      try {
        if (toggle.checked) localStorage.setItem(preference, 'yes')
        else localStorage.removeItem(preference)
        update(ids, !toggle.checked)
      } catch {
        toggle.checked = enabled()
        status.value = status.dataset.failed ?? ''
      }
    })
    const connection = () => {
      const offline = !navigator.onLine && enabled()
      document.documentElement.classList.toggle('offline', offline)
      if (offline && (!location.hash || location.hash === '#gallery')) location.hash = 'favorites'
    }
    connection()
    window.addEventListener('offline', connection)
    window.addEventListener('online', connection)
    toggle.addEventListener('change', connection)
  }
  window.addEventListener('online', () => update(ids))
  window.addEventListener('storage', event => {
    if (event.key !== preference && event.key !== null) return
    if (toggle) toggle.checked = enabled()
    update(ids, !enabled())
  })
  update(saved)
  return update
}
