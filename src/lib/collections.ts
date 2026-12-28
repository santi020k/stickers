const minStickers = 3
const maxStickers = 30
const storageKey = 'santi020k.stickers.collections.v1'
const maxName = 40
const author = 'Santi020k'

interface Collection {
  name: string
  ids: string[]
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
  | 'retired',
  string
>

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
      const { name, ids } = item as Record<string, unknown>
      if (typeof name !== 'string' || !Array.isArray(ids)) return []
      const clean = cleanName(name)
      const list = [...new Set(ids.filter((id): id is string => typeof id === 'string'))]
      return clean && list.length ? [{ name: clean, ids: list.slice(0, maxStickers) }] : []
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

/** Builds a 96 × 96 PNG tray icon from the first sticker, as in the repository archives. */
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
 * `title.txt`, `author.txt`, a 96 × 96 `cover.png` and `001.webp`… with the original bytes, stored uncompressed.
 */
async function buildArchive(title: string, ids: string[]) {
  if (ids.length < minStickers || ids.length > maxStickers) throw new Error('Invalid sticker count')
  const images = await Promise.all(
    ids.map(async id => {
      const response = await fetch(`/stickers/${encodeURIComponent(id)}.webp`)
      if (!response.ok) throw new Error(`Missing image for ${id}`)
      return new Uint8Array(await response.arrayBuffer())
    })
  )
  const first = images[0]
  if (!first) throw new Error('No stickers')
  const { strToU8, zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = {
    'title.txt': strToU8(`${author} · ${title}`),
    'author.txt': strToU8(author),
    'cover.png': await trayIcon(first)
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

/** Wires the collections panel. Call once; pass the returned function the favorites whenever they change. */
export function setupCollections(): (saved: Set<string>) => void {
  const root = document.querySelector('#collections')
  if (!(root instanceof HTMLDetailsElement)) return () => undefined
  const copy = JSON.parse(root.dataset.copy ?? '{}') as Copy
  const picker = element(root, '#collections-picker', HTMLElement)
  const summary = element(root, '#collections-summary', HTMLElement)
  const status = element(root, '#collections-status', HTMLOutputElement)
  const name = element(root, '#collections-name', HTMLInputElement)
  const list = element(root, '#collections-saved', HTMLSelectElement)
  const saveButton = element(root, '#collections-save', HTMLButtonElement)
  const exportButton = element(root, '#collections-export', HTMLButtonElement)
  const openButton = element(root, '#collections-open', HTMLButtonElement)
  const deleteButton = element(root, '#collections-delete', HTMLButtonElement)
  const deleteLabel = element(root, '#collections-delete-label', HTMLElement)
  const saveLabel = element(root, '#collections-save-label', HTMLElement)
  const tiles = [...document.querySelectorAll<HTMLElement>('article.tile[data-id]')]
  const isRetired = (tile: HTMLElement) => tile.dataset.retired === 'true'

  let favorites = new Set<string>()
  // Opening a collection keeps its stickers available without adding them back to favorites.
  let opened = new Set<string>()
  const known = new Set<string>()
  const chosen = new Set<string>()
  let pendingDelete = ''
  let pendingReplace = ''
  let busy = false

  const announce = (message: string) => {
    status.value = message
  }
  const listed = (tile: HTMLElement) => favorites.has(tile.dataset.id ?? '') || opened.has(tile.dataset.id ?? '')
  const eligible = () => tiles.filter(tile => listed(tile) && !isRetired(tile))
  /** Selected IDs in gallery order, so the archive keeps a predictable sequence. */
  const selected = () => eligible().flatMap(tile => (chosen.has(tile.dataset.id ?? '') ? [tile.dataset.id ?? ''] : []))

  function resetDelete() {
    pendingDelete = ''
    deleteLabel.textContent = copy.delete
  }

  function resetReplace() {
    pendingReplace = ''
    saveLabel.textContent = copy.save
  }

  function sync() {
    if (pendingReplace) resetReplace()
    const count = selected().length
    const valid = count >= minStickers && count <= maxStickers
    summary.textContent = format(copy.count, { count, min: minStickers, max: maxStickers })
    exportButton.disabled = busy || !valid
    saveButton.disabled = busy || !count
    exportButton.setAttribute('aria-busy', String(busy))
    for (const input of picker.querySelectorAll<HTMLInputElement>('input[name="collection-sticker"]')) {
      input.checked = chosen.has(input.value)
      // Retired stickers stay unavailable; others stop at the limit instead of silently dropping choices.
      input.disabled = input.closest('[data-retired]') !== null || (!input.checked && count >= maxStickers)
    }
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
    const items = tiles.filter(listed)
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
    for (const id of chosen) if (!favorites.has(id) && !opened.has(id)) chosen.delete(id)
    // New favorites join the selection while there is room, so exporting all favorites is one step.
    for (const tile of tiles) {
      const id = tile.dataset.id ?? ''
      if (!favorites.has(id) || isRetired(tile) || known.has(id)) continue
      known.add(id)
      if (chosen.size < maxStickers) chosen.add(id)
    }
    for (const id of known) if (!favorites.has(id)) known.delete(id)
    renderPicker()
    sync()
  }

  picker.addEventListener('change', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || input.name !== 'collection-sticker') return
    if (input.checked && selected().length < maxStickers) chosen.add(input.value)
    else chosen.delete(input.value)
    sync()
  })
  element(root, '#collections-all', HTMLButtonElement).addEventListener('click', () => {
    chosen.clear()
    for (const tile of eligible().slice(0, maxStickers)) chosen.add(tile.dataset.id ?? '')
    sync()
    if (eligible().length > maxStickers) announce(format(copy.tooMany, { max: maxStickers }))
  })
  element(root, '#collections-none', HTMLButtonElement).addEventListener('click', () => {
    chosen.clear()
    sync()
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
    if (!writeCollections(upsertCollection(collections, { name: title, ids }))) return announce(copy.storage)
    renderSaved(title)
    announce(format(existing ? copy.updated : copy.saved, { name: title, count: ids.length }))
  })
  saveButton.addEventListener('blur', () => {
    if (pendingReplace) resetReplace()
  })
  name.addEventListener('input', () => {
    if (pendingReplace) resetReplace()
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
    const available = new Set(tiles.flatMap(tile => (isRetired(tile) ? [] : [tile.dataset.id ?? ''])))
    chosen.clear()
    for (const id of entry.ids) if (available.has(id) && chosen.size < maxStickers) chosen.add(id)
    opened = new Set(chosen)
    name.value = entry.name
    resetReplace()
    renderPicker()
    sync()
    const missing = entry.ids.length - chosen.size
    announce(
      format(copy.opened, { name: entry.name, count: chosen.size }) +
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
      const blob = await buildArchive(title, ids)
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

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) renderSaved()
  })

  renderSaved('')
  root.hidden = false
  return update
}
