import type { APIRoute } from 'astro'
import sharp from 'sharp'

export function getStaticPaths() {
  return [192, 512].map(size => ({ params: { size: String(size) }, props: { size } }))
}

export const GET: APIRoute<{ size: number }> = async ({ props: { size } }) => {
  const padding = size / 8
  const image = await sharp('public/favicon.svg', { density: 576 })
    .resize(size - 2 * padding)
    .extend({ top: padding, left: padding, bottom: padding, right: padding, background: '#faf9f6' })
    .flatten({ background: '#faf9f6' })
    .png()
    .toBuffer()
  return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/png' } })
}
