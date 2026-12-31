import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import sharp from 'sharp'
import packs from '../src/data/packs.json' with { type: 'json' }
import stickerMaker from '../src/data/sticker-maker.json' with { type: 'json' }

const open = async name => unzipSync(await readFile(`public/downloads/${name}`))
const entry = index => `${String(index + 1).padStart(3, '0')}.webp`
const count = archive => Object.keys(archive).filter(key => key.endsWith('.webp')).length
const downloads = packs.flatMap(pack => [`${pack.id}.wastickers`, ...(pack.extra ? [pack.extra.file] : [])])

test('release downloads match the catalog packs and add-ons exactly', async () => {
  const entries = await readdir('public/downloads', { withFileTypes: true })
  const archives = entries.filter(file => file.name.endsWith('.wastickers'))
  for (const archive of archives) {
    assert.ok(archive.isFile(), archive.name)
    assert.match(archive.name, /^[a-z0-9][a-z0-9-]*\.wastickers$/u)
  }
  assert.deepEqual(archives.map(archive => archive.name).toSorted(), downloads.toSorted())
})

test('Sticker Maker links point to distinct public pages for known packs or add-ons', () => {
  const pages = new Set()
  for (const [id, link] of Object.entries(stickerMaker)) {
    assert.ok(downloads.includes(`${id}.wastickers`), id)
    const url = new URL(link)
    assert.ok(['https://getstickerpack.com', 'https://www.getstickerpack.com'].includes(url.origin), id)
    assert.equal(url.href, url.origin + url.pathname, id)
    assert.match(url.pathname, /^\/stickers\/[^/]+\/?$/u, id)
    pages.add(url.pathname.replace(/\/$/u, ''))
  }
  assert.equal(pages.size, Object.keys(stickerMaker).length)
})

test('El Culto contains 47 individually addressable stickers across three packs', () => {
  const collection = packs.filter(pack => pack.project === 'El Culto')
  assert.deepEqual(
    collection.map(pack => pack.stickers.length),
    [9, 29, 9]
  )
  const additions = collection.flatMap(pack => (pack.extra ? [pack.stickers.length - pack.extra.start] : []))
  assert.deepEqual(additions, [9])
  assert.equal(packs.length, 19)
  assert.equal(packs.flatMap(pack => pack.stickers).length, 301)
  const ids = packs.flatMap(pack => pack.stickers.map(sticker => sticker.id))
  assert.equal(ids.length, new Set(ids).size)
})

test('Santi020k packs have distinct tray icons and the expected sticker counts', async () => {
  const personal = packs.filter(pack => pack.project === 'Santi020k')
  assert.deepEqual(
    personal.map(pack => [pack.id, pack.stickers.length]),
    [
      ['zero', 13],
      ['zero-extra', 6],
      ['zero-memes', 6],
      ['con-zero', 6],
      ['zero-sin-contexto', 15],
      ['la-quincena', 15],
      ['modo-apps', 17],
      ['modo-ci', 13],
      ['la-manada', 13],
      ['noah', 13],
      ['modo-aleja', 28],
      ['con-aleja', 26],
      ['modo-papa', 26],
      ['santi-al-dia', 15],
      ['modo-santi', 21],
      ['modo-dev', 21]
    ]
  )
  const icons = await Promise.all(
    personal.map(async pack => {
      const files = await open(`${pack.id}.wastickers`)
      return files['cover.png']
    })
  )
  assert.equal(new Set(icons.map(icon => createHash('sha256').update(icon).digest('hex'))).size, personal.length)
})

test('new Zero reactions have distinct captions across the catalog', () => {
  const additions = packs.filter(pack =>
    ['zero-extra', 'zero-memes', 'con-zero', 'zero-sin-contexto', 'la-quincena'].includes(pack.id)
  )
  const existing = packs.filter(pack => !additions.includes(pack))
  for (const lang of ['es', 'en']) {
    const caption = sticker =>
      sticker[lang]
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z0-9]/gu, '')
    const seen = new Set(existing.flatMap(pack => pack.stickers.map(caption)))
    for (const sticker of additions.flatMap(pack => pack.stickers)) {
      assert.ok(!seen.has(caption(sticker)), sticker.id)
      seen.add(caption(sticker))
    }
  }
})

test('Zero sin contexto and La quincena keep their archive order', () => {
  const order = id => packs.find(pack => pack.id === id)?.stickers.map(sticker => sticker.id)
  assert.deepEqual(
    order('zero-sin-contexto'),
    [
      'caja',
      'cuchillo',
      'derretido',
      'espia',
      'rendido',
      'corazon',
      'incendio',
      'globo',
      'palomitas',
      'aplauso',
      'lagrimas',
      'escondido',
      'lupa',
      'bandera',
      'cohete'
    ].map(id => `zero-${id}`)
  )
  assert.deepEqual(
    order('la-quincena'),
    [
      'pagaron',
      'vacio',
      'nequi',
      'casa',
      'deuda',
      'caro',
      'merezco',
      'compras',
      'invitas',
      'ahorro',
      'facturas',
      'descuento',
      'transferencia',
      'prestamo',
      'pago'
    ].map(id => `quincena-${id}`)
  )
})

test('the six Zero packs stay together at the front of the catalog', () => {
  assert.deepEqual(
    packs.slice(0, 6).map(pack => pack.id),
    ['zero', 'zero-extra', 'zero-memes', 'con-zero', 'zero-sin-contexto', 'la-quincena']
  )
})

test('only the two mustache packs are retired from future updates', () => {
  assert.deepEqual(
    packs.filter(pack => pack.deprecated).map(pack => pack.id),
    ['modo-santi', 'modo-dev']
  )
})

test('retired reactions keep their direct downloads outside the active catalog', async () => {
  const ids = new Set(packs.flatMap(pack => pack.stickers.map(sticker => sticker.id)))
  const removed = ['mi-turno', 'modo-zombi', 'mis-amores', 'aleja-te-adoro', 'te-lo-dije', 'sin-peleas', 'todo-tuyo']
  await Promise.all(
    removed.map(async id => {
      assert.ok(!ids.has(id), id)
      const image = await sharp(`public/stickers/${id}.webp`).metadata()
      assert.deepEqual([image.width, image.height, image.format], [512, 512, 'webp'], id)
    })
  )
})

for (const pack of packs) {
  test(`${pack.name} includes a tray icon and all bilingual reactions in archive order`, async () => {
    const files = await open(`${pack.id}.wastickers`)
    assert.equal(count(files), pack.stickers.length)
    assert.ok(pack.stickers.length >= 3 && pack.stickers.length <= 30)
    const title = pack.project === 'Santi020k' ? `${pack.project} · ${pack.name}` : pack.name
    if (pack.project === 'El Culto') assert.match(title, /^El Culto - .+/u)
    assert.equal(strFromU8(files['title.txt']), title)
    assert.equal(strFromU8(files['author.txt']), pack.project)
    const icon = await sharp(files['cover.png']).metadata()
    assert.deepEqual([icon.width, icon.height, icon.format], [96, 96, 'png'])
    for (const id of pack.cover) assert.ok(pack.stickers.some(sticker => sticker.id === id))
    const unique = new Set()
    await Promise.all(
      pack.stickers.map(async (sticker, index) => {
        assert.match(sticker.id, /^[a-z0-9-]+$/u)
        assert.ok(sticker.es && sticker.en && sticker.prompt.en && sticker.prompt.es)
        const image = files[entry(index)]
        assert.ok(image.length <= 100000)
        const info = await sharp(image).metadata()
        assert.deepEqual([info.format, info.width, info.height, info.hasAlpha], ['webp', 512, 512, true])
        if (pack.project === 'Santi020k') {
          const alpha = await sharp(image).extractChannel('alpha').raw().toBuffer()
          const margin = 16
          const inside = position => position >= margin && position < 512 - margin
          assert.ok(
            alpha.every((opacity, pixel) => opacity === 0 || (inside(pixel % 512) && inside(Math.floor(pixel / 512)))),
            sticker.id
          )
        }
        unique.add(createHash('sha256').update(image).digest('hex'))
      })
    )
    assert.equal(unique.size, pack.stickers.length)
    if (pack.extra) {
      const addition = await open(pack.extra.file)
      assert.match(pack.extra.name, /^El Culto - .+/u)
      assert.equal(strFromU8(addition['title.txt']), pack.extra.name)
      assert.equal(strFromU8(addition['author.txt']), pack.project)
      const start = pack.extra.start
      assert.equal(count(addition), pack.stickers.length - start)
      assert.notDeepEqual(addition['cover.png'], files['cover.png'])
      for (let i = 0; i < count(addition); i++) assert.deepEqual(addition[entry(i)], files[entry(i + start)])
    }
  })
}
