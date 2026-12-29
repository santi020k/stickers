import type { APIRoute } from 'astro'
import sharp from 'sharp'
import { stickerFiles } from '../../lib/archives'

export async function getStaticPaths() {
  return (await stickerFiles()).map(({ id, bytes }) => ({ params: { id }, props: { bytes } }))
}

export const GET: APIRoute<{ bytes: Uint8Array }> = async ({ props }) => {
  const image = await sharp(props.bytes)
    .resize(1200, 630, { fit: 'contain', withoutEnlargement: true, background: '#eee8ff' })
    .flatten({ background: '#eee8ff' })
    .jpeg({ quality: 90 })
    .toBuffer()
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg' } })
}
