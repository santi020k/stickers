/**
 * The pack being built, kept in this browser only so a refresh or a language switch restores it.
 * Names never leave local storage: shared links carry only IDs, their order and the cover.
 */
const draftKey = 'santi020k.stickers.collection-draft.v1'

interface Draft {
  /** Chosen sticker IDs in pack order. */
  ids: string[]
  cover: string
  name: string
  /** Chosen stickers that came from an opened collection rather than favorites. */
  opened: string[]
  /** Favorites already offered to the draft, so deselected ones stay out after a refresh. */
  seen: string[]
}

const strings = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : []

export function readDraft(): Draft | undefined {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(draftKey) ?? 'null')
    if (typeof data !== 'object' || data === null) return
    const { ids, cover, name, opened, seen } = data as Record<string, unknown>
    return {
      ids: strings(ids),
      cover: typeof cover === 'string' ? cover : '',
      name: typeof name === 'string' ? name : '',
      opened: strings(opened),
      seen: strings(seen)
    }
  } catch {
    return undefined
  }
}

export function writeDraft(draft: Draft) {
  try {
    localStorage.setItem(draftKey, JSON.stringify(draft))
  } catch {
    // The draft lasts for this page when storage is blocked.
  }
}
