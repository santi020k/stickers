import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import sharp from 'sharp'
import packs from '../src/data/packs.json' with { type: 'json' }

const open = async name => unzipSync(await readFile(`public/downloads/${name}`))
const entry = index => `${String(index + 1).padStart(3, '0')}.webp`
const count = archive => Object.keys(archive).filter(key => key.endsWith('.webp')).length

test('El Culto contains 44 individually addressable stickers across three packs', () => {
  const collection = packs.filter(pack => pack.project === 'El Culto')
  assert.deepEqual(
    collection.map(pack => pack.stickers.length),
    [8, 28, 8]
  )
  const ids = packs.flatMap(pack => pack.stickers.map(sticker => sticker.id))
  assert.equal(ids.length, new Set(ids).size)
})

for (const pack of packs) {
  test(`${pack.name} includes a tray icon and all bilingual reactions in archive order`, async () => {
    const files = await open(`${pack.id}.wastickers`)
    assert.equal(count(files), pack.stickers.length)
    assert.ok(pack.stickers.length >= 3 && pack.stickers.length <= 30)
    assert.ok(strFromU8(files['title.txt']).includes(pack.name))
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
        unique.add(createHash('sha256').update(image).digest('hex'))
      })
    )
    assert.equal(unique.size, pack.stickers.length)
    if (pack.extra) {
      const addition = await open(pack.extra.file)
      const start = pack.extra.start
      assert.equal(count(addition), pack.stickers.length - start)
      assert.notDeepEqual(addition['cover.png'], files['cover.png'])
      for (let i = 0; i < count(addition); i++) assert.deepEqual(addition[entry(i)], files[entry(i + start)])
    }
  })
}
