import type { APIRoute } from 'astro'
import { stickerFiles } from '../../lib/archives'

export async function getStaticPaths() {
  const files = await stickerFiles()
  return files.map(({ id, bytes }) => ({ params: { id }, props: { bytes } }))
}

export const GET: APIRoute<{ bytes: Uint8Array }> = ({ props }) =>
  new Response(new Uint8Array(props.bytes), { headers: { 'Content-Type': 'image/webp' } })
