import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@santi020k/og'
import sharp from 'sharp'

const artwork = new URL('../public/share.png', import.meta.url)

// Every locale and pack uses the same authored PNG. Keep OG's working copy
// outside public so regeneration never overwrites the original or deploys it twice.
export default defineConfig({
  root: fileURLToPath(new URL('../', import.meta.url)),
  cache: { manifest: '.og/cache.json', sources: ['public/share.png'] },
  outputDirectory: '.og',
  routeManifest: { cacheBust: true, file: 'public/og/manifest.json', publicPath: '/' },
  cards: [
    {
      data: {},
      output: 'share.png',
      route: {
        pathname: '/',
        alt: 'Stickers by Santi020k · Zero, Modo apps, Modo CI, La manada, Noah, Aleja, Santi & El Culto',
        schemaTypes: ['CollectionPage']
      }
    }
  ],
  async renderer(_, { width, height, format }) {
    const bytes = await readFile(artwork)
    const image = await sharp(bytes).metadata()
    if (image.width !== width || image.height !== height || image.format !== format) {
      throw new Error(`Expected public/share.png to be a ${width} × ${height} PNG`)
    }
    return bytes
  }
})
