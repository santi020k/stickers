const recentKey = 'santi020k.stickers.recent.v1'
const limit = 24
function loadRecent(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]')
    if (Array.isArray(ids)) return ids.filter((id): id is string => typeof id === 'string').slice(0, limit)
  } catch {
    // Session-only history when storage is unavailable.
  }
  return []
}
export let recent = loadRecent()
export function trackRecent(link: HTMLAnchorElement, refresh: () => void) {
  function record(id: unknown) {
    if (typeof id !== 'string' || !id) return
    recent = [id, ...recent.filter(item => item !== id)].slice(0, limit)
    try {
      localStorage.setItem(recentKey, JSON.stringify(recent))
    } catch {
      // Keep the in-memory list.
    }
    refresh()
  }
  link.addEventListener('click', () => record(link.download.replace(/^santi020k-|\.webp$/gu, '')))
  document.addEventListener('sticker-shared', event => {
    if (event instanceof CustomEvent) record(event.detail)
  })
  window.addEventListener('storage', event => {
    if (!event.key || event.key === recentKey) {
      recent = loadRecent()
      refresh()
    }
  })
}

export function syncQuery(query: string, topic: string) {
  const url = new URL(location.href)
  if (query) url.searchParams.set('q', query)
  else url.searchParams.delete('q')
  if (topic === 'all') url.searchParams.delete('filter')
  else url.searchParams.set('filter', topic)
  if (url.href !== location.href) history.replaceState(history.state, '', url)
  // The other language opens with the same search and topic.
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.languages a[hreflang]')) {
    const target = new URL(link.pathname, url)
    if (query) target.searchParams.set('q', query)
    if (topic !== 'all') target.searchParams.set('filter', topic)
    if (url.hash === '#favorites' || url.hash.startsWith('#collection=')) target.hash = url.hash
    link.setAttribute('href', target.pathname + target.search + target.hash)
  }
}

export function setupDiscovery(cards: HTMLElement[], show: (card: HTMLElement) => void) {
  const daily = document.querySelector<HTMLButtonElement>('#daily')
  const active = cards.filter(card => !card.dataset.retired)
  daily?.addEventListener('click', () => {
    const day = Math.floor(Date.now() / 86400000)
    const pick = active[day % active.length]
    if (pick) show(pick)
  })
  const menu = document.querySelector<HTMLDetailsElement>('.discover details')
  if (!menu) return
  document.addEventListener('click', event => {
    if (event.target instanceof Node && !menu.contains(event.target)) menu.open = false
  })
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      menu.open = false
      menu.querySelector('summary')?.focus()
    }
  })
}
