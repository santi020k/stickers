import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { generate } from '@santi020k/og'
import sharp from 'sharp'
import { home, packs, route } from '../src/lib/catalog.ts'
import { characterPath, characters } from '../src/lib/characters.ts'
import config from './generate-og-images.mjs'
import { fitName } from './og-pack-card.mjs'

test('the committed social cards are current without a previous build', () => {
  // The CLI owns the fingerprint, which also follows the config's imports. Ask it whether the committed
  // cards and manifest are current instead of recomputing the versions here.
  const check = spawnSync('pnpm', ['exec', 'santi-og', 'check', '--config', 'scripts/generate-og-images.mjs'], {
    encoding: 'utf8'
  })
  assert.equal(check.status, 0, `Run pnpm run generate:og\n${check.stdout}${check.stderr}`)
  const tracked = spawnSync('git', ['ls-files', '--', '.og-cache.json', 'public/og', 'public/share.png'], {
    encoding: 'utf8'
  })
  // The cache, the manifest, both home cards and one card per pack or character and language.
  assert.equal(
    tracked.stdout.trim().split('\n').length,
    4 + (packs.length + characters.length) * 2,
    'Commit every generated card'
  )
})

test('every pack has its own card in both languages and the home card keeps its artwork', async context => {
  const stagingDirectory = await mkdtemp(join(tmpdir(), 'stickers-og-'))
  context.after(() => rm(stagingDirectory, { recursive: true, force: true }))
  await generate(config, { stagingDirectory })
  assert.deepEqual(await readFile(join(stagingDirectory, 'default/share.png')), await readFile('public/share.png'))

  const { routes } = JSON.parse(await readFile('public/og/manifest.json', 'utf8'))
  const paths = [
    home('en'),
    ...['es', 'en'].flatMap(lang => [
      ...packs.map(pack => route(lang, pack)),
      ...characters.map(character => characterPath(lang, character))
    ])
  ]
  assert.deepEqual(Object.keys(routes).sort(), [home('es'), ...paths].sort())
  assert.match(routes['/'].images[0].url, /^\/share\.png\?v=[a-f0-9]{12}$/u)
  await Promise.all(
    paths.map(async path => {
      const [{ output, url }] = routes[path].images
      assert.match(url, /^\/og\/(?:en|es)\/[a-z0-9-]+\.jpg\?v=[a-f0-9]{12}$/u)
      const bytes = await readFile(join('public', output))
      // WhatsApp skips large previews, so keep each card well below its limit.
      assert.ok(bytes.length < 200000, `${output} has ${bytes.length} bytes`)
      const { format, height, width } = await sharp(bytes).metadata()
      assert.deepEqual([format, width, height], ['jpeg', 1200, 630])
    })
  )
})

test('a long pack name shrinks on its card and never loses a word', () => {
  // Every character is 0.6 em wide here. The real renderer measures the font.
  const wrap = (value, { maximumLines, maximumWidth, size }) => {
    const limit = Math.floor(maximumWidth / (size * 0.6))
    const lines = ['']
    for (const word of value.split(' ')) {
      const next = `${lines.at(-1)} ${word}`.trim()
      if (next.length <= limit) lines[lines.length - 1] = next
      else lines.push(word.slice(0, limit))
    }
    return lines.filter(Boolean).slice(0, maximumLines)
  }
  const short = fitName('Zero', wrap)
  const long = fitName('Memes del parche', wrap)
  assert.deepEqual(short.lines, ['Zero'])
  assert.deepEqual(long.lines, ['Memes del', 'parche'])
  assert.ok(long.size < short.size)
  assert.deepEqual(fitName('El Culto - El Dúo', wrap).lines, ['El Culto -', 'El Dúo'])
  assert.throws(() => fitName('M'.repeat(40), wrap), /does not fit/u)
})
