import { setupCollections } from './collections'
import { clearRecent, recent, setupDiscovery, syncQuery, trackRecent } from './discovery'
import { setupOffline } from './offline'
import { updatePreview } from './preview-tools'
import { setupRelated } from './related'
import { entryOf, parseQuery, rank } from './search'
import { setupSwipe } from './swipe'

function get<E extends HTMLElement>(selector: string, kind: { new (): E }) {
  const el = document.querySelector(selector)
  if (!(el instanceof kind)) throw new Error(`Missing ${selector}`)
  return el
}

const storageKey = 'santi020k.stickers.favorites.v1'
function readSaved(): Set<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(ids)) {
      const known = onHome ? new Set(cards.map(card => card.dataset.id)) : undefined
      return new Set(ids.filter((id): id is string => typeof id === 'string' && (!known || known.has(id))))
    }
  } catch {
    // A blocked or corrupt store still allows session-only favorites.
  }
  return new Set()
}

const cards = [...document.querySelectorAll<HTMLElement>('article.tile')]
const filters = [...document.querySelectorAll<HTMLButtonElement>('[data-filter]')]
const search = get('#query', HTMLInputElement)
const clear = get('#clear', HTMLButtonElement)
const savedLink = get('.saved', HTMLAnchorElement)
const gallery = get('#gallery', HTMLElement)
const label = get('#gallery-label', HTMLElement)
const defaultTitle = label.textContent
const preview = get('#preview', HTMLDialogElement)
const like = get('#like', HTMLButtonElement)
const download = get('#save', HTMLAnchorElement)
const feedback = get('#feedback', HTMLOutputElement)
const copyButton = get('#copy', HTMLButtonElement)
const copyIcon = get('#copy .ui-icon', HTMLElement)
const next = get('#next', HTMLButtonElement)
const prev = get('#previous', HTMLButtonElement)
const night = get('#night', HTMLButtonElement)
const guide = get('#install', HTMLDialogElement)
const onHome = Boolean(document.querySelector('.featured'))

// Home page groups. An open group is the active gallery filter, so the two never disagree.
const groupPanels = [...document.querySelectorAll<HTMLDetailsElement>('details[data-group]')]
const labels = new Map(
  [...filters, ...groupPanels].flatMap(element => {
    const id = element.dataset.filter ?? element.dataset.group
    const name = element.dataset.label
    return id && name ? [[id, name] as const] : []
  })
)

const personal = document.querySelector<HTMLElement>('#personal')
const collections = onHome ? setupCollections() : undefined
const random = get('#random', HTMLButtonElement)
const tip = get('#empty-tip', HTMLElement)
const defaultTip = tip.textContent
// Rules in search.ts: a prompt containing “con” must not turn a solo sticker into “Con Aleja”.
const searchIndex = cards.map(entryOf)
const packNames = [...new Set(cards.map(card => card.dataset.pack ?? ''))]
let saved = readSaved()
const syncOffline = setupOffline(saved)
const params = new URLSearchParams(location.search)
search.value = (params.get('q') ?? '').slice(0, search.maxLength)
const knownFilters = new Set([...filters.map(button => button.dataset.filter), ...labels.keys()])
const requested = params.get('filter') ?? ''
let filter = knownFilters.has(requested) ? requested : 'all'
let matches = cards
let selection: HTMLElement | undefined
let isFavorites = false
const wall = get('.wall', HTMLElement)
const emojiButtons = [...document.querySelectorAll<HTMLButtonElement>('.emoji-shortcuts [data-emoji]')]
const clearRecentButton = document.querySelector<HTMLButtonElement>('#clear-recent')
const status = get('#search-status', HTMLOutputElement)
let announced = ''
let announceTimer: ReturnType<typeof setTimeout> | undefined

/** Reads the result count once typing pauses, and only when the message changes. */
function announce(message?: string, delay = 600) {
  clearTimeout(announceTimer)
  announceTimer = setTimeout(() => {
    const { one = '', many = '', empty = '' } = status.dataset
    const count = matches.length === 1 ? one : many.replace('{count}', String(matches.length))
    const text = message ?? (matches.length ? count : empty)
    if (text === announced) return
    announced = text
    status.value = text
  }, delay)
}

// Shortcuts that cannot find anything on this page stay hidden.
for (const button of emojiButtons) {
  const query = parseQuery(button.dataset.emoji ?? '', packNames)
  button.hidden = !searchIndex.some(entry => rank(entry, query) !== undefined)
}

function results() {
  const query = parseQuery(search.value, packNames)
  const ranks = new Map<HTMLElement, number>()
  clear.hidden = !search.value
  get('kbd', HTMLElement).hidden = Boolean(search.value)
  label.textContent = isFavorites ? (label.dataset.favorites ?? '') : (labels.get(filter) ?? defaultTitle)
  for (const panel of groupPanels) {
    const open = panel.dataset.group === filter
    if (panel.open !== open) panel.open = open
  }
  get('#exit-favorites', HTMLAnchorElement).hidden = !isFavorites
  if (isFavorites) savedLink.setAttribute('aria-current', 'location')
  else savedLink.removeAttribute('aria-current')
  get('#liked-total', HTMLElement).textContent = saved.size ? String(saved.size) : ''
  for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
  for (const button of emojiButtons)
    button.setAttribute('aria-pressed', String(search.value.trim() === button.dataset.emoji))
  syncQuery(search.value, filter)
  if (personal) personal.hidden = !isFavorites
  if (isFavorites) collections?.update(saved)
  const inRecent = filter === 'recent'
  if (clearRecentButton) clearRecentButton.hidden = !inRecent || !recent.length
  tip.textContent = inRecent && !recent.length ? (tip.dataset.recent ?? '') : defaultTip
  matches = cards.filter((card, position) => {
    const active = saved.has(card.dataset.id ?? '')
    const entry = searchIndex[position]
    const byTopic = inRecent
      ? recent.includes(card.dataset.id ?? '')
      : filter === 'all' || card.dataset.topics?.split(' ').includes(filter)
    const inScope = (!isFavorites || active) && byTopic
    const score = inScope && entry ? rank(entry, query) : undefined
    if (score !== undefined) ranks.set(card, score)
    card.hidden = score === undefined
    card.querySelector('button')?.setAttribute('aria-pressed', String(active))
    return !card.hidden
  })
  // Move the tiles instead of using CSS order, so Tab follows the visible order. Clearing restores the original.
  // Recent keeps its own order; a search lists exact captions first and keeps the gallery order within each rank.
  const ranked = !inRecent && query.groups.length > 0
  if (inRecent) matches.sort((a, b) => recent.indexOf(a.dataset.id ?? '') - recent.indexOf(b.dataset.id ?? ''))
  else if (ranked) matches.sort((a, b) => (ranks.get(a) ?? 4) - (ranks.get(b) ?? 4))
  const ordered = inRecent || ranked ? matches : cards
  if (ordered.some((card, index) => wall.children[index] !== card)) wall.prepend(...ordered)
  random.disabled = !matches.some(card => !card.dataset.retired)
  const emptyList = isFavorites && !cards.some(card => saved.has(card.dataset.id ?? ''))
  get('.count', HTMLElement).textContent = String(matches.length)
  get('#empty', HTMLElement).hidden = Boolean(matches.length) || emptyList
  get('#empty-saved', HTMLElement).hidden = !emptyList
}

function favorite(card: HTMLElement) {
  const id = card.dataset.id
  if (!id) return
  if (saved.has(id)) saved.delete(id)
  else saved.add(id)
  try {
    localStorage.setItem(storageKey, JSON.stringify([...saved]))
  } catch {
    // Favorites remain available on this page if private browsing blocks writes.
  }
  syncOffline?.(saved)
  results()
  if (card.hidden && !preview.open) gallery.focus({ preventScroll: true })
}

function show(card: HTMLElement) {
  const link = card.querySelector('a')
  const picture = card.querySelector('img')
  if (!link || !picture) return
  selection = card
  get('#add-to-chat', HTMLButtonElement).hidden = Boolean(card.dataset.retired)
  const { prompt, caption, pack, page, id } = card.dataset
  // A related reaction may sit outside the current results; arrows then return to the results.
  const at = matches.indexOf(card)
  get('#position', HTMLElement).textContent = at < 0 ? '' : `${at + 1} / ${matches.length}`
  get('#question', HTMLElement).textContent = prompt ?? ''
  get('#caption', HTMLElement).textContent = caption ?? ''
  const source = get('#source', HTMLAnchorElement)
  source.textContent = pack ?? ''
  source.href = page ?? '/'
  const img = new Image(512, 512)
  img.alt = ''
  img.src = picture.getAttribute('src') ?? picture.src
  get('#picture', HTMLElement).replaceChildren(img)
  download.href = link.href
  download.download = link.download
  like.setAttribute('aria-pressed', String(saved.has(id ?? '')))
  prev.disabled = matches.length <= (at < 0 ? 0 : 1)
  next.disabled = prev.disabled
  copyIcon.dataset.uiLivingState = 'idle'
  feedback.value = ''
  updatePreview(card)
  related?.(card)
  if (!preview.open) preview.showModal()
}

function move(step: number) {
  if (!selection || !matches.length) return
  const at = matches.indexOf(selection)
  const target = at < 0 ? matches.at(step > 0 ? 0 : -1) : matches[(at + step + matches.length) % matches.length]
  if (target) show(target)
}
const related = setupRelated(cards, card => {
  show(card)
  get('#caption', HTMLElement).focus()
})
setupSwipe(get('.chat', HTMLElement), move)

function toggleSavedView(value: boolean, initial: boolean) {
  isFavorites = value
  if (!initial) {
    search.value = ''
    filter = 'all'
  }
  results()
  gallery.focus({ preventScroll: true })
  gallery.scrollIntoView({ block: 'start' })
}

function followLink(initial = false) {
  if (location.hash === '#guide') guide.showModal()
  // A shared collection opens in the pack builder without changing this browser's favorites.
  const shared = onHome && collections && location.hash.startsWith('#collection=') ? location.hash.slice(1) : ''
  const toSaved = location.hash === '#favorites' || Boolean(shared)
  if (onHome && (toSaved || isFavorites)) toggleSavedView(toSaved, initial)
  if (shared) collections?.openShared(shared)
  const target = cards.find(card => location.hash === `#sticker-${card.dataset.id}`)
  if (target) {
    if (target.hidden) reset()
    show(target)
  }
}

for (const card of cards) {
  const sticker = card.querySelector('a')
  const heart = card.querySelector('button')
  if (sticker && typeof preview.showModal === 'function') {
    sticker.setAttribute('aria-haspopup', 'dialog')
    sticker.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      show(card)
    })
  }
  heart?.addEventListener('click', () => favorite(card))
}
for (const button of filters) {
  button.addEventListener('click', () => {
    filter = button.dataset.filter ?? 'all'
    results()
    announce(undefined, 0)
  })
}
for (const panel of groupPanels) {
  panel.addEventListener('toggle', () => {
    const id = panel.dataset.group ?? 'all'
    // Opening one group closes the previous one first; only the last closed group clears the filter.
    if (panel.open ? filter === id : filter !== id || groupPanels.some(other => other.open)) return
    filter = panel.open ? id : 'all'
    results()
    announce(undefined, 0)
  })
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-show]')) {
  button.addEventListener('click', () => {
    const id = button.dataset.show ?? 'all'
    // The button lists the whole group, so it leaves the favorites view.
    if (isFavorites) {
      history.replaceState(null, '', location.pathname + location.search)
      toggleSavedView(false, false)
    }
    search.value = ''
    filter = id
    results()
    announce(undefined, 0)
    gallery.focus({ preventScroll: true })
    gallery.scrollIntoView({ block: 'start' })
  })
}
for (const button of emojiButtons) {
  button.addEventListener('click', () => {
    const symbol = button.dataset.emoji ?? ''
    search.value = search.value.trim() === symbol ? '' : symbol
    results()
    announce(undefined, 0)
  })
}
clearRecentButton?.addEventListener('click', () => {
  clearRecent()
  results()
  announce(clearRecentButton.dataset.cleared, 0)
  document.querySelector<HTMLButtonElement>('[data-filter="recent"]')?.focus()
})

function reset() {
  filter = 'all'
  search.value = ''
  results()
  search.focus()
}

get('#reset', HTMLButtonElement).addEventListener('click', reset)
get('#browse', HTMLButtonElement).addEventListener('click', () => {
  location.hash = 'gallery'
})
search.addEventListener('input', () => {
  results()
  announce()
})
clear.addEventListener('click', () => {
  search.value = ''
  results()
  announce(undefined, 0)
  search.focus()
})
if (onHome)
  savedLink.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    location.hash = isFavorites ? 'gallery' : 'favorites'
  })
window.addEventListener('hashchange', () => followLink())
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    saved = readSaved()
    syncOffline?.(saved)
    results()
    if (preview.open && selection) {
      if (matches.includes(selection)) show(selection)
      else preview.close()
    }
  }
})
like.addEventListener('click', () => {
  if (!selection) return
  const index = matches.indexOf(selection)
  favorite(selection)
  if (!matches.length) preview.close()
  else if (selection.hidden && index >= 0) {
    const replacement = matches[index % matches.length]
    if (replacement) show(replacement)
  } else show(selection)
})
prev.addEventListener('click', () => move(-1))
next.addEventListener('click', () => move(1))
night.addEventListener('click', () => {
  const active = get('.chat', HTMLElement).classList.toggle('dark')
  get('#night .ui-icon', HTMLElement).dataset.uiLivingState = active ? '1' : '0'
  night.setAttribute('aria-pressed', String(active))
})
function stickerUrl(card: HTMLElement) {
  return `${location.origin}${document.documentElement.lang === 'en' ? '/en' : ''}/s/${card.dataset.id}/`
}

const shareButton = get('#share-link', HTMLButtonElement)
shareButton.hidden = typeof navigator.share !== 'function'
shareButton.addEventListener('click', async () => {
  if (!selection) return
  const card = selection
  feedback.value = ''
  try {
    await navigator.share({ title: card.dataset.caption ?? document.title, url: stickerUrl(card) })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    if (selection === card) feedback.value = stickerUrl(card)
  }
})

async function copyLink() {
  if (!selection) return
  const card = selection
  const url = stickerUrl(card)
  try {
    await navigator.clipboard.writeText(url)
    if (selection !== card) return
    copyIcon.dataset.uiLivingState = 'copied'
    feedback.value = copyButton.dataset.copied ?? url
  } catch {
    if (selection !== card) return
    copyIcon.dataset.uiLivingState = 'idle'
    feedback.value = url
  }
}
copyButton.addEventListener('click', () => {
  void copyLink()
})
preview.addEventListener('close', () => {
  if (location.hash.startsWith('#sticker-')) history.replaceState(null, '', location.pathname + location.search)
  if (selection?.hidden) gallery.focus({ preventScroll: true })
})
document.addEventListener('keydown', event => {
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return
  if (guide.open || event.metaKey || event.ctrlKey || event.altKey) return
  if (preview.open) {
    if (event.key === 'ArrowRight') move(1)
    if (event.key === 'ArrowLeft') move(-1)
  } else if (event.key === '/' && event.target !== search) {
    event.preventDefault()
    search.focus()
  }
})
if (typeof guide.showModal === 'function') {
  guide.append(get('#guide', HTMLElement))
  for (const link of document.querySelectorAll('a[href="#guide"]')) {
    link.setAttribute('aria-haspopup', 'dialog')
    link.addEventListener('click', event => {
      event.preventDefault()
      guide.showModal()
    })
  }
  guide.addEventListener('close', () => {
    if (location.hash === '#guide') history.replaceState(null, '', location.pathname + location.search)
  })
}
random.addEventListener('click', () => {
  const choices = matches.filter(card => !card.dataset.retired)
  const pick = choices[Math.floor(Math.random() * choices.length)]
  if (pick) show(pick)
})
setupDiscovery(cards, card => {
  if (isFavorites) {
    history.replaceState(null, '', location.pathname)
    toggleSavedView(false, false)
  }
  if (card.hidden) reset()
  show(card)
})
trackRecent(download, () => {
  if (filter === 'recent') results()
})
document.documentElement.classList.add('ready')
results()
followLink(true)
