import { readFile } from 'node:fs/promises'
import type { APIRoute } from 'astro'
import { unzipSync } from 'fflate'
import { packs } from '../../lib/catalog'

export async function getStaticPaths() {
  const routes = await Promise.all(
    packs.map(async pack => {
      const entries = unzipSync(await readFile(`public/downloads/${pack.id}.wastickers`))
      return pack.stickers.map(({ id }, index) => {
        const bytes = entries[`${String(index + 1).padStart(3, '0')}.webp`]
        if (!bytes) throw new Error(`Missing image for ${id}`)
        return { params: { id }, props: { bytes } }
      })
    })
  )
  return routes.flat()
}

export const GET: APIRoute<{ bytes: Uint8Array }> = ({ props }) =>
  new Response(new Uint8Array(props.bytes), { headers: { 'Content-Type': 'image/webp' } })
