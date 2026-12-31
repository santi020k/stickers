import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig, PRESET_VERSION } from '@santi020k/og'
import { createPresetRenderer } from '@santi020k/og/presets'
import sharp from 'sharp'
import { appearsIn, characterPath, characters } from '../src/lib/characters.ts'
import { renderPackCard } from './og-pack-card.mjs'

const root = new URL('../', import.meta.url)
const read = path => readFile(new URL(path, root), 'utf8')
const fonts = 'node_modules/@fontsource-variable'

// Read the catalog as data. An import would mark every card stale after any edit to a caption or keyword.
const packs = JSON.parse(await read('src/data/packs.json'))
const styles = await read('src/styles/layout.css')
const favicon = await read('public/favicon.svg')
const logo = favicon.replace(/<title>.*?<\/title>/su, '').replace(/^<svg [^>]*>|<\/svg>\s*$/gu, '')

function palette(color) {
  const colors = new RegExp(`^\\.${color} \\{\\s*--paper: (#[\\da-f]{6});\\s*--pencil: (#[\\da-f]{6});`, 'mu').exec(
    styles
  )
  if (!colors) throw new Error(`Missing --paper and --pencil for .${color} in src/styles/layout.css`)
  return { paper: colors[1], pencil: colors[2] }
}

function packCard(pack, lang) {
  const archive = `public/downloads/${pack.id}.wastickers`
  const summary = `${pack.stickers.length} stickers ${lang === 'es' ? 'para' : 'for'} WhatsApp`
  return {
    data: {
      ...palette(pack.color),
      archive,
      color: pack.color,
      cover: pack.cover.map(id => pack.stickers.findIndex(sticker => sticker.id === id)),
      domain: 'stickers.santi020k.com',
      layout: 'pack',
      logo: `<g fill="none" stroke="#211f25" stroke-linejoin="round" stroke-width="3.5">${logo}</g>`,
      summary,
      title: pack.name
    },
    output: `og/${lang}/${pack.id}.jpg`,
    route: {
      pathname: `${lang === 'es' ? '/' : '/en/'}packs/${pack.id}/`,
      alt: `${pack.name} · ${summary}`,
      schemaTypes: ['CollectionPage']
    },
    sources: [archive]
  }
}

function characterCard(character, lang) {
  const source = packs.find(pack => pack.id === (character.packs[0] ?? 'la-manada'))
  const count = packs.flatMap(pack => pack.stickers.filter(item => appearsIn(character, pack.id, item.id))).length
  const card = packCard({ ...source, name: character.name, cover: character.cover ?? source.cover }, lang)
  card.output = `og/${lang}/character-${character.id}.jpg`
  card.route.pathname = characterPath(lang, character)
  card.data.summary = `${count} stickers ${lang === 'es' ? 'para' : 'for'} WhatsApp`
  card.route.alt = `${character.name} · ${card.data.summary}`
  return card
}

const renderPack = createPresetRenderer({
  layouts: { pack: { footer: false, header: false, render: renderPackCard } },
  onWarning: warning => {
    throw new Error(warning.message)
  },
  sharp: { jpeg: { chromaSubsampling: '4:4:4', mozjpeg: true, quality: 86 } },
  typography: {
    family: 'Bricolage Grotesque',
    file: `${fonts}/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2`,
    // The second face draws the handwritten part of the wordmark.
    code: { family: 'Caveat', file: `${fonts}/caveat/files/caveat-latin-wght-normal.woff2` }
  }
})

const share = 'public/share.png'

function englishHomeCard() {
  const card = packCard(
    packs.find(pack => pack.id === 'zero'),
    'en'
  )
  card.output = 'og/en/home.jpg'
  card.route.pathname = '/en/'
  card.data.title = 'WhatsApp stickers'
  card.data.summary = `${packs.length} packs · ${packs.reduce((sum, pack) => sum + pack.stickers.length, 0)} stickers`
  card.route.alt = `${card.data.title} · ${card.data.summary}`
  return card
}

// The Spanish home page keeps the authored PNG. Its card passes the same bytes through, so regeneration never changes it.
async function renderShare({ width, height, format }) {
  const bytes = await readFile(new URL(share, root))
  const image = await sharp(bytes).metadata()
  if (image.width !== width || image.height !== height || image.format !== format) {
    throw new Error(`Expected ${share} to be a ${width} × ${height} PNG`)
  }
  return bytes
}

const renderer = (data, context) => (data.layout === 'pack' ? renderPack(data, context) : renderShare(context))
renderer.sourceFiles = data => (data.layout === 'pack' ? renderPack.sourceFiles(data) : [])

export default defineConfig({
  root: fileURLToPath(root),
  cache: { key: `preset-v${PRESET_VERSION}`, manifest: '.og-cache.json' },
  outputDirectory: 'public',
  routeManifest: { cacheBust: true, file: 'public/og/manifest.json', publicPath: '/' },
  cards: [
    {
      data: {},
      output: 'share.png',
      route: {
        pathname: '/',
        alt: 'Stickers by Santi020k · Zero, Modo apps, Modo CI, La manada, Noah, Aleja, Santi & El Culto',
        schemaTypes: ['CollectionPage']
      },
      sources: [share]
    },
    englishHomeCard(),
    ...packs.flatMap(pack => ['es', 'en'].map(lang => packCard(pack, lang))),
    ...characters.flatMap(character => ['es', 'en'].map(lang => characterCard(character, lang)))
  ],
  renderer
})
