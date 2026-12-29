/**
 * Conversation builder. Markup: src/components/Conversation.astro.
 * The conversation lives only in memory: nothing goes to storage, the URL or the network.
 */
import { exportChat } from './export-chat'

type Side = 'left' | 'right'
type Entry = { side: Side; text: string } | { side: Side; id: string }

const maxEntries = 16
const maxText = 160

type Copy = Record<string, string>

function element<E extends Element>(root: ParentNode, selector: string, kind: { new (): E }) {
  const el = root.querySelector(selector)
  if (!(el instanceof kind)) throw new Error(`Missing ${selector}`)
  return el
}

const format = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/gu, (match, key: string) => String(values[key] ?? match))

const searchable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function setupConversation() {
  const dialog = document.querySelector('#chat-maker')
  if (!(dialog instanceof HTMLDialogElement) || typeof dialog.showModal !== 'function') return
  const copy: Copy = JSON.parse(dialog.dataset.copy ?? '{}')
  const open = element(document, '#chat-open', HTMLButtonElement)
  const dark = element(dialog, '#chat-dark', HTMLButtonElement)
  const preview = element(dialog, '#chat-preview', HTMLElement)
  const thread = element(dialog, '#chat-thread', HTMLOListElement)
  const empty = element(dialog, '#chat-empty', HTMLElement)
  const template = element(dialog, '#chat-entry', HTMLTemplateElement)
  const text = element(dialog, '#chat-text', HTMLTextAreaElement)
  const add = element(dialog, '#chat-add', HTMLButtonElement)
  const addLabel = element(dialog, '#chat-add-label', HTMLElement)
  const cancel = element(dialog, '#chat-cancel', HTMLButtonElement)
  const toggle = element(dialog, '#chat-sticker', HTMLButtonElement)
  const toggleLabel = element(dialog, '#chat-sticker-label', HTMLElement)
  const picker = element(dialog, '#chat-picker', HTMLElement)
  const search = element(dialog, '#chat-search', HTMLInputElement)
  const none = element(dialog, '#chat-none', HTMLElement)
  const exportButton = element(dialog, '#chat-export', HTMLButtonElement)
  const clear = element(dialog, '#chat-clear', HTMLButtonElement)
  const count = element(dialog, '#chat-count', HTMLElement)
  const status = element(dialog, '#chat-status', HTMLOutputElement)
  const sides = [...dialog.querySelectorAll<HTMLInputElement>('input[name="chat-side"]')]
  const list = element(dialog, '#chat-options', HTMLFieldSetElement)
  const prototype = element(dialog, '#chat-option', HTMLTemplateElement)
  const catalog: [string, string, string, string][] = JSON.parse(list.dataset.items ?? '[]')
  const stickers = new Map(catalog.map(([id, name]) => [id, name]))
  const options: HTMLButtonElement[] = []
  const toggleText = toggleLabel.textContent ?? ''

  let entries: Entry[] = []
  let editing: number | undefined
  let armedClear = false
  let busy = false

  const side = (): Side => (sides.find(input => input.checked)?.value === 'right' ? 'right' : 'left')
  const setSide = (value: Side) => {
    for (const input of sides) input.checked = input.value === value
  }
  const nameOf = (entry: Entry) => {
    if ('id' in entry) return stickers.get(entry.id) ?? entry.id
    return entry.text.length > 40 ? `${entry.text.slice(0, 39)}…` : entry.text
  }
  const say = (message: string) => {
    status.textContent = message
  }
  const disarm = () => {
    armedClear = false
  }

  function render(focus?: { index: number; action: string }) {
    thread.replaceChildren(
      ...entries.flatMap((entry, index) => {
        const item = template.content.firstElementChild?.cloneNode(true)
        if (!(item instanceof HTMLLIElement)) return []
        item.dataset.side = entry.side
        if (index === editing) item.dataset.editing = 'true'
        const content = element(item, '.chat-content', HTMLElement)
        const label = document.createElement('span')
        label.className = 'chat-sr'
        label.textContent = `${copy[entry.side] ?? entry.side}: `
        if ('id' in entry) {
          const img = new Image(160, 160)
          img.src = `/thumbs/384/${encodeURIComponent(entry.id)}.webp`
          img.alt = stickers.get(entry.id) ?? ''
          img.decoding = 'async'
          img.className = 'chat-sticker'
          content.replaceChildren(label, img)
        } else {
          const bubble = document.createElement('p')
          bubble.className = 'chat-bubble'
          bubble.append(label, entry.text)
          content.replaceChildren(bubble)
        }
        const name = nameOf(entry)
        for (const button of item.querySelectorAll<HTMLButtonElement>('[data-action]')) {
          const action = button.dataset.action ?? ''
          const title = `${copy[action] ?? action}: ${name}`
          button.setAttribute('aria-label', title)
          button.title = title
          if (action === 'up') button.disabled = index === 0
          if (action === 'down') button.disabled = index === entries.length - 1
        }
        return [item]
      })
    )
    const full = entries.length >= maxEntries
    empty.hidden = entries.length > 0
    exportButton.disabled = busy || entries.length === 0
    clear.disabled = busy || entries.length === 0
    add.disabled = full && editing === undefined
    toggle.disabled = full && editing === undefined
    if (toggle.disabled) closePicker()
    count.textContent = format(copy.count ?? '', { count: entries.length, max: maxEntries })
    addLabel.textContent = (editing === undefined ? copy.add : copy.save) ?? ''
    cancel.hidden = editing === undefined
    if (focus) {
      const items = thread.children
      const target = items[Math.min(focus.index, items.length - 1)]
      // At either end, a move button gives focus to the opposite one.
      const opposites: Record<string, string> = { up: 'down', down: 'up' }
      const opposite = opposites[focus.action] ?? focus.action
      const button =
        target?.querySelector<HTMLButtonElement>(`[data-action="${focus.action}"]:not(:disabled)`) ??
        target?.querySelector<HTMLButtonElement>(`[data-action="${opposite}"]:not(:disabled)`) ??
        target?.querySelector<HTMLButtonElement>('[data-action]:not(:disabled)')
      if (button) button.focus()
      else text.focus()
    }
  }

  function openPicker() {
    // Build the picker only when it is opened, keeping the initial gallery small.
    if (!options.length) {
      for (const [id, name, translation, keywords] of catalog) {
        const button = prototype.content.firstElementChild?.cloneNode(true)
        if (!(button instanceof HTMLButtonElement)) continue
        button.dataset.id = id
        button.dataset.search = searchable([id, name, translation, keywords].join(' '))
        const image = new Image(96, 96)
        image.alt = name
        image.loading = 'lazy'
        image.src = `/thumbs/192/${id}.webp`
        button.append(image)
        options.push(button)
      }
      list.append(...options)
    }
    picker.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    search.focus()
  }
  function closePicker() {
    picker.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  }
  function stopEditing() {
    editing = undefined
    toggleLabel.textContent = toggleText
    text.value = ''
  }

  function filterOptions() {
    const terms = searchable(search.value).split(/\s+/u).filter(Boolean)
    let shown = 0
    for (const option of options) {
      const haystack = option.dataset.search ?? ''
      const match = terms.every(term => haystack.includes(term))
      option.hidden = !match
      if (match) shown += 1
    }
    none.hidden = shown > 0
  }

  /** Adds or replaces an entry and reports it. Returns false when the conversation is full. */
  function place(entry: Entry) {
    disarm()
    if (editing !== undefined && entries[editing]) {
      entries = entries.with(editing, entry)
      say(format(copy.updated ?? '', { name: nameOf(entry) }))
      const index = editing
      stopEditing()
      render({ index, action: 'edit' })
      return true
    }
    if (entries.length >= maxEntries) {
      say(format(copy.full ?? '', { max: maxEntries }))
      return false
    }
    entries = [...entries, entry]
    say(format(copy.added ?? '', { name: nameOf(entry) }))
    render()
    preview.scrollTop = preview.scrollHeight
    return true
  }

  function addText() {
    const value = text.value.trim().slice(0, maxText)
    if (!value) {
      say(copy.noText ?? '')
      text.focus()
      return
    }
    const wasEditing = editing !== undefined
    if (place({ side: side(), text: value })) {
      text.value = ''
      if (!wasEditing) text.focus()
    }
  }

  function addSticker(id: string) {
    if (!stickers.has(id)) {
      say(copy.retired ?? '')
      return false
    }
    return place({ side: side(), id })
  }

  open.addEventListener('click', () => {
    if (!dialog.open) dialog.showModal()
  })
  dark.addEventListener('click', () => {
    const on = dark.getAttribute('aria-pressed') !== 'true'
    dark.setAttribute('aria-pressed', String(on))
    preview.classList.toggle('dark', on)
  })
  add.addEventListener('click', addText)
  text.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      addText()
    }
  })
  cancel.addEventListener('click', () => {
    const index = editing ?? 0
    stopEditing()
    closePicker()
    render({ index, action: 'edit' })
  })
  toggle.addEventListener('click', () => {
    if (picker.hidden) openPicker()
    else closePicker()
  })
  search.addEventListener('input', filterOptions)
  picker.addEventListener('click', event => {
    const option = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.chat-option') : null
    if (!option?.dataset.id) return
    const replacing = editing !== undefined
    if (addSticker(option.dataset.id)) {
      closePicker()
      if (!replacing) toggle.focus()
    }
  })

  thread.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-action]') : null
    const item = button?.closest('li')
    if (!button || !item) return
    const index = [...thread.children].indexOf(item)
    const entry = entries[index]
    if (!entry) return
    disarm()
    const action = button.dataset.action
    if (action === 'delete') {
      entries = entries.toSpliced(index, 1)
      if (editing === index) stopEditing()
      else if (editing !== undefined && editing > index) editing -= 1
      say(format(copy.removed ?? '', { name: nameOf(entry) }))
      render({ index, action: 'delete' })
    } else if (action === 'up' || action === 'down') {
      const to = index + (action === 'up' ? -1 : 1)
      const neighbor = entries[to]
      if (!neighbor) return
      entries = entries.with(index, neighbor).with(to, entry)
      if (editing === index) editing = to
      else if (editing === to) editing = index
      say(format(copy.moved ?? '', { name: nameOf(entry), position: to + 1, count: entries.length }))
      render({ index: to, action })
    } else if (action === 'flip') {
      const next: Side = entry.side === 'left' ? 'right' : 'left'
      entries = entries.with(index, { ...entry, side: next })
      say(format(copy.flipped ?? '', { name: nameOf(entry), side: copy[next] ?? next }))
      render({ index, action })
    } else if (action === 'edit') {
      editing = index
      setSide(entry.side)
      say(format(copy.editing ?? '', { name: nameOf(entry) }))
      if ('id' in entry) {
        text.value = ''
        toggleLabel.textContent = copy.replace ?? toggleText
        render()
        openPicker()
      } else {
        text.value = entry.text
        toggleLabel.textContent = copy.replace ?? toggleText
        closePicker()
        render()
        text.focus()
        text.select()
      }
    }
  })

  clear.addEventListener('click', () => {
    if (!armedClear) {
      armedClear = true
      say(copy.confirmClear ?? '')
      return
    }
    disarm()
    entries = []
    stopEditing()
    closePicker()
    say(copy.cleared ?? '')
    render()
    text.focus()
  })

  exportButton.addEventListener('click', async () => {
    if (busy || !entries.length) return
    disarm()
    busy = true
    render()
    say(copy.exporting ?? '')
    try {
      await exportChat(
        entries.map(entry => ({ ...entry })),
        preview.classList.contains('dark')
      )
      say(copy.exported ?? '')
    } catch {
      say(copy.failed ?? '')
    } finally {
      busy = false
      render()
      exportButton.focus()
    }
  })

  // Keep the gallery shortcuts (such as “/” for search) from acting behind the dialog.
  dialog.addEventListener('keydown', event => event.stopPropagation())
  dialog.addEventListener('close', () => {
    if (editing !== undefined) stopEditing()
    closePicker()
    disarm()
    render()
  })

  // The preview dialog offers to add its sticker as a reply.
  const fromPreview = document.querySelector('#add-to-chat')
  const previewDialog = document.querySelector('#preview')
  const save = document.querySelector('#save')
  if (fromPreview instanceof HTMLButtonElement && save instanceof HTMLAnchorElement) {
    const currentId = () => {
      const match = /\/stickers\/([^/?#]+)\.webp$/u.exec(new URL(save.href, location.href).pathname)
      return match?.[1] ? decodeURIComponent(match[1]) : ''
    }
    const sync = () => {
      fromPreview.disabled = !stickers.has(currentId())
    }
    new MutationObserver(sync).observe(save, { attributes: true, attributeFilter: ['href'] })
    sync()
    fromPreview.addEventListener('click', () => {
      const id = currentId()
      if (previewDialog instanceof HTMLDialogElement && previewDialog.open) previewDialog.close()
      if (!dialog.open) dialog.showModal()
      if (editing !== undefined) stopEditing()
      closePicker()
      if (stickers.has(id)) {
        setSide('right')
        addSticker(id)
      } else say(copy.retired ?? '')
      render({ index: entries.length - 1, action: 'edit' })
    })
  }

  render()
}
