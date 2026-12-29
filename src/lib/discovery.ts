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
/** Forgets the stickers used from this browser. */
export function clearRecent() {
  recent = []
  try {
    localStorage.removeItem(recentKey)
  } catch {
    // Nothing stored.
  }
}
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
  for (const type of ['sticker-shared', 'sticker-copied'])
    document.addEventListener(type, event => {
      if (event instanceof CustomEvent) record(event.detail)
    })
  window.addEventListener('storage', event => {
    if (!event.key || event.key === recentKey) {
      recent = loadRecent()
      refresh()
    }
  })
}

/** Writes the search and active filters, such as `?filter=group-zero&filter=pick-chisme`. */
export function syncQuery(query: string, active: readonly string[]) {
  const url = new URL(location.href)
  if (query) url.searchParams.set('q', query)
  else url.searchParams.delete('q')
  url.searchParams.delete('filter')
  for (const id of active) url.searchParams.append('filter', id)
  if (url.href !== location.href) history.replaceState(history.state, '', url)
  // The other language opens with the same search and filters.
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.languages a[hreflang]')) {
    const target = new URL(link.pathname, url)
    if (query) target.searchParams.set('q', query)
    for (const id of active) target.searchParams.append('filter', id)
    if (url.hash === '#favorites' || url.hash.startsWith('#collection=')) target.hash = url.hash
    link.setAttribute('href', target.pathname + target.search + target.hash)
  }
}

/** Spread each group over the entire cycle so the largest pack never takes over the final weeks. */
function interleave<T>(lists: T[][]) {
  return lists
    .flatMap(list => list.map((item, index) => ({ item, slot: (index + 0.5) / list.length })))
    .sort((a, b) => a.slot - b.slot)
    .map(entry => entry.item)
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const name = key(item)
    groups.set(name, [...(groups.get(name) ?? []), item])
  }
  return [...groups.values()]
}

/**
 * The daily cycle: active stickers alternate between characters, and each character's packs take turns.
 * It depends only on the gallery order, which is the same in both languages, so every sticker
 * appears once per cycle.
 */
function dailyRotation(cards: HTMLElement[]) {
  const active = cards.filter(card => !card.dataset.retired)
  const byCharacter = groupBy(active, card => card.dataset.cast?.split(' ')[0] || `pack:${card.dataset.pack ?? ''}`)
  return interleave(byCharacter.map(group => interleave(groupBy(group, card => card.dataset.pack ?? ''))))
}

/** The sticker for the current UTC day. */
function dailyPick(rotation: HTMLElement[]) {
  if (!rotation.length) return
  const day = Math.floor(Date.now() / 86_400_000)
  return rotation[((day % rotation.length) + rotation.length) % rotation.length]
}

export function setupDiscovery(cards: HTMLElement[], show: (card: HTMLElement) => void) {
  const daily = document.querySelector<HTMLButtonElement>('#daily')
  const rotation = dailyRotation(cards)
  daily?.addEventListener('click', () => {
    const pick = dailyPick(rotation)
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
