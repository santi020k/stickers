import updates from '../data/updates.json' with { type: 'json' }
import type { Pack } from './catalog'

const releases: Record<string, { date: string; added: number; total: number }> = updates

// Pack archives keep their original order. New stickers are appended to the end.
export function packUpdate(pack: Pack) {
  if (pack.deprecated) return
  const release = releases[pack.id]
  if (
    !release ||
    release.total !== pack.stickers.length ||
    !Number.isInteger(release.added) ||
    release.added < 1 ||
    release.added > release.total
  ) {
    throw new Error(`Check the latest additions for ${pack.id} in updates.json`)
  }
  return { date: release.date, stickers: pack.stickers.slice(-release.added) }
}
