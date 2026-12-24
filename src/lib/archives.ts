import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { packs } from './catalog'

/** Every sticker with its original bytes, read from the archives that people download. */
export async function stickerFiles() {
  const files = await Promise.all(
    packs.map(async pack => {
      const entries = unzipSync(await readFile(`public/downloads/${pack.id}.wastickers`))
      return pack.stickers.map(({ id }, index) => {
        const bytes = entries[`${String(index + 1).padStart(3, '0')}.webp`]
        if (!bytes) throw new Error(`Missing image for ${id}`)
        return { id, bytes }
      })
    })
  )
  return files.flat()
}
