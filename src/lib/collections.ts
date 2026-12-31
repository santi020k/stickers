import { readDraft, writeDraft } from './draft'
import { parseShared, sharedFragment, showCode } from './shared-collection'

const minStickers = 3
const maxStickers = 30
const storageKey = 'santi020k.stickers.collections.v1'
const maxName = 40
const author = 'Santi020k'

interface Collection {
  name: string
  /** Sticker IDs in pack order. */
  ids: string[]
  /** The sticker drawn as the tray icon. Older entries have none and use the first sticker. */
  cover?: string
}

type Copy = Record<
  | 'count'
  | 'tooFew'
  | 'tooMany'
  | 'noName'
  | 'saved'
  | 'updated'
  | 'opened'
  | 'missing'
  | 'deleted'
  | 'confirmDelete'
  | 'confirmLabel'
  | 'confirmReplace'
  | 'replaceLabel'
  | 'save'
  | 'delete'
  | 'choose'
  | 'none'
  | 'exporting'
  | 'exported'
  | 'storage'
  | 'failed'
  | 'defaultName'
  | 'retired'
  | 'cover'
  | 'isCover'
  | 'coverSet'
  | 'linkCopied'
  | 'linkReady'
  | 'sharedOpened'
  | 'sharedInvalid',
  string
>

export interface Collections {
  /** Call with the favorites whenever they change. */
  update: (saved: Set<string>) => void
  /** Opens a shared link fragment such as `collection=a,b,c&cover=b` without changing favorites. */
  openShared: (fragment: string) => void
}

/** Trims and collapses whitespace, removes control characters and limits the length. */
function cleanName(name: string) {
  return name
    .replace(/\p{C}+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, maxName)
    .trim()
}

/** A safe file name for the archive, keeping the repository's `santi020k-` prefix. */
function fileName(name: string) {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
  return `santi020k-${slug || 'favoritos'}.wastickers`
}

function readCollections(): Collection[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.flatMap(item => {
      if (typeof item !== 'object' || item === null) return []
      const { name, ids, cover } = item as Record<string, unknown>
      if (typeof name !== 'string' || !Array.isArray(ids)) return []
      const clean = cleanName(name)
      const list = [...new Set(ids.filter((id): id is string => typeof id === 'string'))].slice(0, maxStickers)
      if (!clean || !list.length) return []
      return [{ name: clean, ids: list, ...(typeof cover === 'string' && list.includes(cover) ? { cover } : {}) }]
    })
  } catch {
    return []
  }
}

function writeCollections(list: Collection[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(list))
    return true
  } catch {
    // Private browsing may block writes; the current selection still works.
    return false
  }
}

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0

/** Adds or replaces a collection by name, keeping the newest first. */
function upsertCollection(list: Collection[], entry: Collection) {
  return [entry, ...list.filter(item => !same(item.name, entry.name))]
}

/** Builds a 96 × 96 PNG tray icon from the cover sticker, as in the repository archives. */
async function trayIcon(bytes: Uint8Array) {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/webp' }))
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 96
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, 96, 96)
  bitmap.close()
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Creates a `.wastickers` archive with the same layout as `public/downloads/`:
 * `title.txt`, `author.txt`, a 96 × 96 `cover.png` and `001.webp`… in the chosen order,
 * with the original bytes, stored uncompressed.
 */
async function buildArchive(title: string, ids: string[], cover: string) {
  if (ids.length < minStickers || ids.length > maxStickers) throw new Error('Invalid sticker count')
  const images = await Promise.all(
    ids.map(async id => {
      const response = await fetch(`/stickers/${encodeURIComponent(id)}.webp`)
      if (!response.ok) throw new Error(`Missing image for ${id}`)
      return new Uint8Array(await response.arrayBuffer())
    })
  )
  const icon = images[Math.max(0, ids.indexOf(cover))]
  if (!icon) throw new Error('No stickers')
  const { strToU8, zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = {
    'title.txt': strToU8(`${author} · ${title}`),
    'author.txt': strToU8(author),
    'cover.png': await trayIcon(icon)
  }
  for (const [index, bytes] of images.entries()) files[`${String(index + 1).padStart(3, '0')}.webp`] = bytes
  return new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/octet-stream' })
}

function format(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/gu, (match, key: string) => String(values[key] ?? match))
}

function element<E extends HTMLElement>(root: ParentNode, selector: string, kind: { new (): E }) {
  const el = root.querySelector(selector)
  if (!(el instanceof kind)) throw new Error(`Missing ${selector}`)
  return el
}

const inert: Collections = { update: () => undefined, openShared: () => undefined }

/** Wires the collections panel. Call once. */
export function setupCollections(): Collections {
  const panel = document.querySelector('#collections')
  if (!(panel instanceof HTMLDetailsElement)) return inert
  const root = panel
  const copy = JSON.parse(root.dataset.copy ?? '{}') as Copy
  const picker = element(root, '#collections-picker', HTMLElement)
  const summary = element(root, '#collections-summary', HTMLElement)
  const status = element(root, '#collections-status', HTMLOutputElement)
  const name = element(root, '#collections-name', HTMLInputElement)
  const list = element(root, '#collections-saved', HTMLSelectElement)
  const saveButton = element(root, '#collections-save', HTMLButtonElement)
  const exportButton = element(root, '#collections-export', HTMLButtonElement)
  const shareButton = element(root, '#collections-share', HTMLButtonElement)
  const openButton = element(root, '#collections-open', HTMLButtonElement)
  const deleteButton = element(root, '#collections-delete', HTMLButtonElement)
  const deleteLabel = element(root, '#collections-delete-label', HTMLElement)
  const saveLabel = element(root, '#collections-save-label', HTMLElement)
  const code = element(root, '#collections-qr', HTMLElement)
  const orderSection = element(root, '#collections-order-wrap', HTMLElement)
  const orderList = element(orderSection, '[data-slot="reorderable-list-items"]', HTMLElement)
  const orderTemplate = element(root, '#collections-order-item', HTMLTemplateElement)
  const tiles = [...document.querySelectorAll<HTMLElement>('article.tile[data-id]')]
  const byId = new Map(tiles.map(tile => [tile.dataset.id ?? '', tile]))
  const isRetired = (tile: HTMLElement) => tile.dataset.retired === 'true'

  let favorites = new Set<string>()
  // Opening a collection keeps its stickers available without adding them back to favorites.
  let opened = new Set<string>()
  const known = new Set<string>()
  // Chosen stickers in pack order. New choices join the end.
  let chosen: string[] = []
  let cover = ''
  let pendingDelete = ''
  let pendingReplace = ''
  let busy = false
  // The draft is saved once favorites are known, and not while a shared link is shown unchanged.
  let ready = false
  let fromLink = false
  const draft = readDraft()
  if (draft) {
    chosen = draft.ids.filter(id => byId.has(id)).slice(0, maxStickers)
    cover = draft.cover
    opened = new Set(draft.opened.filter(id => chosen.includes(id)))
    for (const id of draft.seen) known.add(id)
    name.value = cleanName(draft.name)
  }

  function persist() {
    if (!ready || fromLink) return
    writeDraft({
      ids: chosen,
      cover,
      name: name.value.slice(0, maxName),
      opened: chosen.filter(id => opened.has(id) && !favorites.has(id)),
      seen: [...known]
    })
  }
  /** A change made here turns a shared or opened pack into this browser's draft. */
  function edited() {
    fromLink = false
  }

  const announce = (message: string) => {
    status.value = message
  }
  const listed = (id: string) => favorites.has(id) || opened.has(id)
  const usable = (id: string) => {
    const tile = byId.get(id)
    return tile !== undefined && listed(id) && !isRetired(tile)
  }
  /** Chosen IDs that can go in the archive, in pack order. */
  const selected = () => chosen.filter(usable)
  const choose = (id: string) => {
    if (!chosen.includes(id)) chosen.push(id)
  }
  const deselect = (id: string) => {
    chosen = chosen.filter(item => item !== id)
  }
  /** The cover stays where the person put it; it falls back to the first sticker. */
  const coverOf = (ids: string[]) => (ids.includes(cover) ? cover : (ids[0] ?? ''))

  function resetDelete() {
    pendingDelete = ''
    deleteLabel.textContent = copy.delete
  }

  function resetReplace() {
    pendingReplace = ''
    saveLabel.textContent = copy.save
  }

  function clearCode() {
    code.hidden = true
    delete code.dataset.link
  }

  function syncCover() {
    for (const button of orderList.querySelectorAll<HTMLButtonElement>('[data-cover]')) {
      const active = button.dataset.cover === cover
      button.setAttribute('aria-pressed', String(active))
      button.closest('li')?.toggleAttribute('data-cover-active', active)
    }
  }

  function renderOrder(ids: string[]) {
    const current = [...orderList.children].map(item => (item as HTMLElement).dataset.value)
    if (current.length !== ids.length || current.some((id, index) => id !== ids[index])) {
      orderList.replaceChildren(
        ...ids.flatMap(id => {
          const item = orderTemplate.content.firstElementChild?.cloneNode(true)
          if (!(item instanceof HTMLElement)) return []
          const caption = byId.get(id)?.dataset.caption ?? id
          item.dataset.value = id
          item.dataset.label = caption
          const img = item.querySelector('img')
          if (img) img.src = `/thumbs/192/${encodeURIComponent(id)}.webp`
          const text = item.querySelector('.collections-caption')
          if (text) text.textContent = caption
          const button = item.querySelector<HTMLButtonElement>('[data-cover]')
          if (button) {
            button.dataset.cover = id
            button.setAttribute('aria-label', format(copy.cover, { name: caption }))
            button.title = button.getAttribute('aria-label') ?? ''
          }
          const badge = item.querySelector('.collections-cover-badge')
          if (badge) badge.textContent = copy.isCover
          return [item]
        })
      )
    }
    orderSection.hidden = ids.length < 2
    syncCover()
  }

  function sync() {
    if (pendingReplace) resetReplace()
    const ids = selected()
    const count = ids.length
    const valid = count >= minStickers && count <= maxStickers
    cover = coverOf(ids)
    if (code.dataset.link && !code.dataset.link.endsWith(`#${sharedFragment(ids, cover)}`)) clearCode()
    summary.textContent = format(copy.count, { count, min: minStickers, max: maxStickers })
    exportButton.disabled = busy || !valid
    shareButton.disabled = busy || !valid
    saveButton.disabled = busy || !count
    exportButton.setAttribute('aria-busy', String(busy))
    for (const input of picker.querySelectorAll<HTMLInputElement>('input[name="collection-sticker"]')) {
      input.checked = chosen.includes(input.value)
      // Retired stickers stay unavailable; others stop at the limit instead of silently dropping choices.
      input.disabled = input.closest('[data-retired]') !== null || (!input.checked && count >= maxStickers)
    }
    renderOrder(ids)
    persist()
  }

  function renderSaved(keep?: string) {
    const collections = readCollections()
    const current = keep ?? list.value
    const options = collections.map(item => {
      const option = document.createElement('option')
      option.value = item.name
      option.textContent = `${item.name} (${item.ids.length})`
      return option
    })
    const empty = document.createElement('option')
    empty.value = ''
    empty.textContent = collections.length ? copy.choose : copy.none
    list.replaceChildren(empty, ...options)
    list.value = collections.some(item => item.name === current) ? current : ''
    list.disabled = !collections.length
    openButton.disabled = !list.value
    deleteButton.disabled = !list.value
    resetDelete()
  }

  function renderPicker() {
    const items = tiles.filter(tile => listed(tile.dataset.id ?? ''))
    picker.replaceChildren(
      ...items.map(tile => {
        const id = tile.dataset.id ?? ''
        const caption = tile.dataset.caption ?? id
        const label = document.createElement('label')
        label.className = 'collections-option'
        const input = document.createElement('input')
        input.type = 'checkbox'
        input.name = 'collection-sticker'
        input.value = id
        const img = new Image(48, 48)
        img.src = `/thumbs/192/${encodeURIComponent(id)}.webp`
        img.alt = ''
        img.loading = 'lazy'
        img.decoding = 'async'
        const text = document.createElement('span')
        text.className = 'collections-caption'
        text.textContent = caption
        if (isRetired(tile)) {
          input.disabled = true
          label.dataset.retired = 'true'
          label.title = copy.retired
          text.textContent = `${caption} · ${copy.retired}`
        }
        label.append(input, img, text)
        return label
      })
    )
    picker.hidden = !items.length
  }

  function update(saved: Set<string>) {
    favorites = new Set(saved)
    chosen = chosen.filter(listed)
    // New favorites join the selection while there is room, so exporting all favorites is one step.
    for (const tile of tiles) {
      const id = tile.dataset.id ?? ''
      if (!favorites.has(id) || isRetired(tile) || known.has(id)) continue
      known.add(id)
      if (chosen.length < maxStickers) choose(id)
    }
    for (const id of known) if (!favorites.has(id)) known.delete(id)
    ready = true
    renderPicker()
    sync()
  }

  /** Shows a list of IDs, such as a saved or shared collection, without touching favorites. */
  function load(ids: string[], coverId: string | undefined) {
    const available = ids.filter(id => {
      const tile = byId.get(id)
      return tile && !isRetired(tile)
    })
    chosen = available.slice(0, maxStickers)
    opened = new Set(chosen)
    cover = coverId && chosen.includes(coverId) ? coverId : (chosen[0] ?? '')
    resetReplace()
    renderPicker()
    sync()
    return ids.length - chosen.length
  }

  picker.addEventListener('change', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || input.name !== 'collection-sticker') return
    edited()
    if (input.checked && selected().length < maxStickers) choose(input.value)
    else deselect(input.value)
    sync()
  })
  element(root, '#collections-all', HTMLButtonElement).addEventListener('click', () => {
    // Keeps the current order and adds the rest in gallery order.
    edited()
    chosen = selected()
    for (const tile of tiles) {
      const id = tile.dataset.id ?? ''
      if (usable(id) && chosen.length < maxStickers) choose(id)
    }
    sync()
    if (tiles.filter(tile => usable(tile.dataset.id ?? '')).length > maxStickers)
      announce(format(copy.tooMany, { max: maxStickers }))
  })
  element(root, '#collections-none', HTMLButtonElement).addEventListener('click', () => {
    edited()
    chosen = []
    sync()
  })

  orderSection.addEventListener('ui:reorder', event => {
    if (!(event instanceof CustomEvent)) return
    const order: unknown = (event.detail as { order?: unknown } | null)?.order
    if (!Array.isArray(order)) return
    const ids = order.filter((id): id is string => typeof id === 'string')
    if (new Set(ids).size !== chosen.length || ids.length !== chosen.length || !ids.every(id => chosen.includes(id)))
      return
    chosen = ids
    clearCode()
    if (pendingReplace) resetReplace()
    edited()
    persist()
  })
  orderList.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-cover]') : null
    if (!button?.dataset.cover) return
    cover = button.dataset.cover
    clearCode()
    resetReplace()
    syncCover()
    edited()
    persist()
    announce(format(copy.coverSet, { name: byId.get(cover)?.dataset.caption ?? cover }))
  })

  saveButton.addEventListener('click', () => {
    const title = cleanName(name.value)
    if (!title) {
      announce(copy.noName)
      name.focus()
      return
    }
    name.value = title
    const ids = selected()
    const collections = readCollections()
    // Names match without case or accents, so “Papa” would replace “Papá”. A second press confirms.
    const existing = collections.find(item => same(item.name, title))
    if (existing && pendingReplace !== title) {
      pendingReplace = title
      saveLabel.textContent = copy.replaceLabel
      announce(format(copy.confirmReplace, { existing: existing.name, name: title }))
      return
    }
    resetReplace()
    if (!writeCollections(upsertCollection(collections, { name: title, ids, cover: coverOf(ids) })))
      return announce(copy.storage)
    renderSaved(title)
    announce(format(existing ? copy.updated : copy.saved, { name: title, count: ids.length }))
  })
  saveButton.addEventListener('blur', () => {
    if (pendingReplace) resetReplace()
  })
  name.addEventListener('input', () => {
    if (pendingReplace) resetReplace()
    edited()
    persist()
  })

  list.addEventListener('change', () => {
    openButton.disabled = !list.value
    deleteButton.disabled = !list.value
    resetDelete()
  })

  openButton.addEventListener('click', () => {
    const entry = readCollections().find(item => item.name === list.value)
    if (!entry) {
      renderSaved()
      return
    }
    edited()
    const missing = load(entry.ids, entry.cover)
    name.value = entry.name
    persist()
    announce(
      format(copy.opened, { name: entry.name, count: chosen.length }) +
        (missing ? ` ${format(copy.missing, { count: missing })}` : '')
    )
  })

  deleteButton.addEventListener('click', () => {
    const target = list.value
    if (!target) return
    // A second press on the same collection confirms; changing the choice cancels.
    if (pendingDelete !== target) {
      pendingDelete = target
      deleteLabel.textContent = copy.confirmLabel
      announce(format(copy.confirmDelete, { name: target }))
      return
    }
    if (!writeCollections(readCollections().filter(item => item.name !== target))) return announce(copy.storage)
    renderSaved('')
    list.focus()
    announce(format(copy.deleted, { name: target }))
  })
  deleteButton.addEventListener('blur', () => {
    if (pendingDelete) resetDelete()
  })

  async function exportPack() {
    const ids = selected()
    if (ids.length < minStickers || ids.length > maxStickers) {
      announce(format(ids.length < minStickers ? copy.tooFew : copy.tooMany, { min: minStickers, max: maxStickers }))
      return
    }
    const title = cleanName(name.value) || copy.defaultName
    busy = true
    sync()
    announce(copy.exporting)
    try {
      const blob = await buildArchive(title, ids, coverOf(ids))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName(title)
      link.hidden = true
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
      announce(format(copy.exported, { name: title, count: ids.length }))
    } catch {
      announce(copy.failed)
    } finally {
      busy = false
      sync()
      exportButton.focus()
    }
  }
  exportButton.addEventListener('click', () => {
    void exportPack()
  })

  // The link carries only sticker IDs, their order and the cover. Names and preview messages stay here.
  async function shareLink() {
    const ids = selected()
    if (ids.length < minStickers || ids.length > maxStickers) return
    const url = `${location.origin}${location.pathname}#${sharedFragment(ids, coverOf(ids))}`
    void showCode(code, url)
    try {
      await navigator.clipboard.writeText(url)
      announce(copy.linkCopied)
    } catch {
      announce(format(copy.linkReady, { url }))
    }
  }
  shareButton.addEventListener('click', () => {
    void shareLink()
  })

  function openShared(fragment: string) {
    const shared = parseShared(fragment, maxStickers)
    root.open = true
    const available = shared?.ids.filter(id => {
      const tile = byId.get(id)
      return tile && !isRetired(tile)
    })
    if (!shared || !available || available.length < minStickers) {
      announce(copy.sharedInvalid)
      return
    }
    // The shared pack replaces the view, not the saved draft, until it is edited here.
    fromLink = true
    const missing = load(shared.ids, shared.cover)
    name.value = ''
    renderSaved('')
    resetDelete()
    announce(
      format(copy.sharedOpened, { count: chosen.length }) +
        (missing ? ` ${format(copy.missing, { count: missing })}` : '')
    )
  }

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) renderSaved()
  })

  renderSaved('')
  root.hidden = false
  return { update, openShared }
}
