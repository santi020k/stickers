import type { APIRoute } from 'astro'
import sharp from 'sharp'
import { stickerFiles } from '../../../lib/archives'
import { thumbnailSizes } from '../../../lib/catalog'

export async function getStaticPaths() {
  const files = await stickerFiles()
  return thumbnailSizes.flatMap(size =>
    files.map(({ id, bytes }) => ({ params: { size: String(size), id }, props: { bytes, size } }))
  )
}

export const GET: APIRoute<{ bytes: Uint8Array; size: number }> = async ({ props }) => {
  const image = await sharp(props.bytes)
    .resize(props.size)
    .webp({ quality: 80, alphaQuality: 90, effort: 6 })
    .toBuffer()
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/webp' } })
}
