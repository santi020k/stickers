/**
 * Shared collection links: `#collection=<id>,<id>,…&cover=<id>`. They carry stable sticker IDs, their
 * order and the cover, and nothing else, so names, favorites and preview messages stay private.
 */
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const maxFragment = 4000

export function sharedFragment(ids: string[], cover: string) {
  const list = ids.filter(id => idPattern.test(id))
  const tray = list.includes(cover) && cover !== list[0] ? `&cover=${cover}` : ''
  return `collection=${list.join(',')}${tray}`
}

/** Reads a link fragment, with or without `#`. Returns `undefined` for anything that is not a collection. */
export function parseShared(fragment: string, max: number) {
  const text = fragment.replace(/^#/u, '')
  if (!text.startsWith('collection=') || text.length > maxFragment) return
  const params = new URLSearchParams(text)
  const ids = [
    ...new Set(
      (params.get('collection') ?? '')
        .split(',')
        .map(id => id.trim())
        .filter(id => id.length <= 80 && idPattern.test(id))
    )
  ].slice(0, max)
  if (!ids.length) return
  const cover = params.get('cover') ?? ''
  return { ids, cover: ids.includes(cover) ? cover : ids[0] }
}

// Encode the same public link on the device. A failed or unavailable lazy import
// still leaves the copied link or its text fallback.
export async function showCode(frame: HTMLElement, url: string) {
  frame.dataset.link = url
  try {
    const { createLumenQRCode } = await import('@santi020k/lumen-core/qr-code')
    if (frame.dataset.link !== url) return
    const code = createLumenQRCode(url)
    const image = frame.querySelector('img')
    if (code.status !== 'ready' || !image) return
    image.src = code.src
    frame.hidden = false
  } catch {
    frame.hidden = true
  }
}
