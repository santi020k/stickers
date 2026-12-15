import { imageUrl, packs, packUrl } from '../lib/catalog'

export function GET() {
  return Response.json({
    version: 1,
    packs: packs.map(pack => ({
      ...pack,
      download: packUrl(pack),
      stickers: pack.stickers.map(sticker => ({ ...sticker, image: imageUrl(sticker.id) }))
    }))
  })
}
