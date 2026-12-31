import type { APIRoute } from 'astro'
import sharp from 'sharp'
import { stickerFiles } from '../../../lib/archives'

export async function getStaticPaths() {
  return (await stickerFiles()).flatMap(({ id, bytes }) => [
    { params: { id, locale: undefined }, props: { bytes, background: '#eee8ff' } },
    { params: { id, locale: 'en' }, props: { bytes, background: '#ffefd9' } }
  ])
}

export const GET: APIRoute<{ bytes: Uint8Array; background: string }> = async ({ props }) => {
  const { background } = props
  const image = await sharp(props.bytes)
    .resize(1200, 630, { fit: 'contain', withoutEnlargement: true, background })
    .flatten({ background })
    .jpeg({ quality: 90 })
    .toBuffer()
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg' } })
}
