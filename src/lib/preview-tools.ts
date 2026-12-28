interface Tools {
  input: HTMLInputElement
  restore: HTMLButtonElement
  question: HTMLElement
  share: HTMLButtonElement
  feedback: HTMLOutputElement
}

interface Download {
  id: string
  ready?: File
  file: Promise<File | undefined>
}

function find<E extends HTMLElement>(selector: string, kind: { new (): E }) {
  const el = document.querySelector(selector)
  return el instanceof kind ? el : undefined
}

function canShareFiles() {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [new File([], 'sticker.webp', { type: 'image/webp' })] })
  } catch {
    return false
  }
}

let tools: Tools | undefined
let current: HTMLElement | undefined
let download: Download | undefined
let sharing = false
const supported = canShareFiles()

function applyMessage() {
  if (!tools) return
  const message = tools.input.value.trim()
  tools.question.textContent = message || (current?.dataset.prompt ?? '')
  tools.restore.hidden = !message
}

// Fetch the file before the click, so sharing starts while the tap still counts as user activation.
function load(card: HTMLElement): Download | undefined {
  const link = card.querySelector('a')
  const id = card.dataset.id
  if (!link || !id) return
  if (download?.id === id) return download
  const entry: Download = {
    id,
    file: fetch(link.href)
      .then(response => (response.ok ? response.blob() : undefined))
      .then(blob => {
        if (!blob) return
        const file = new File([blob], link.download || `${id}.webp`, { type: 'image/webp' })
        entry.ready = file
        return file
      })
      .catch(() => undefined)
  }
  download = entry
  return entry
}

async function shareSticker() {
  if (!tools || !current || sharing) return
  const card = current
  const { share, feedback } = tools
  sharing = true
  share.setAttribute('aria-disabled', 'true')
  feedback.value = ''
  try {
    const entry = load(card)
    const file = entry?.ready ?? (await entry?.file)
    if (!file || !navigator.canShare({ files: [file] })) throw new Error('Sharing is unavailable')
    await navigator.share({ files: [file] })
    document.dispatchEvent(new CustomEvent('sticker-shared', { detail: card.dataset.id }))
    if (current === card) feedback.value = share.dataset.shared ?? ''
  } catch (error) {
    const cancelled = error instanceof DOMException && error.name === 'AbortError'
    if (current === card && !cancelled) feedback.value = share.dataset.failed ?? ''
  } finally {
    sharing = false
    share.removeAttribute('aria-disabled')
  }
}

function setup(): Tools | undefined {
  const input = find('#message', HTMLInputElement)
  const restore = find('#restore', HTMLButtonElement)
  const question = find('#question', HTMLElement)
  const share = find('#share', HTMLButtonElement)
  const feedback = find('#feedback', HTMLOutputElement)
  if (!input || !restore || !question || !share || !feedback) return
  input.addEventListener('input', applyMessage)
  restore.addEventListener('click', () => {
    input.value = ''
    applyMessage()
    input.focus()
  })
  share.hidden = !supported
  share.addEventListener('click', () => {
    void shareSticker()
  })
  return { input, restore, question, share, feedback }
}

export function updatePreview(card: HTMLElement) {
  tools ??= setup()
  current = card
  applyMessage()
  if (supported) load(card)
}
