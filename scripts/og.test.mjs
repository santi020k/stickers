import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { generate } from '@santi020k/og'
import config from './generate-og-images.mjs'

test('the shared social card preserves the artwork and has a reproducible URL', async context => {
  const stagingDirectory = await mkdtemp(join(tmpdir(), 'stickers-og-'))
  context.after(() => rm(stagingDirectory, { recursive: true, force: true }))
  // Match the CLI fingerprint without relying on a previous build or its cache.
  const configFingerprint = await readFile(new URL('./generate-og-images.mjs', import.meta.url), 'utf8')
  await generate(config, { stagingDirectory, configFingerprint })

  const rendered = await readFile(join(stagingDirectory, 'route-manifest.json'), 'utf8')
  assert.equal(await readFile('public/og/manifest.json', 'utf8'), rendered, 'Run pnpm run generate:og')
  const { url } = JSON.parse(rendered).routes['/'].images[0]
  assert.match(url, /^\/share\.png\?v=[a-f0-9]{12}$/u)
  assert.deepEqual(await readFile(join(stagingDirectory, 'default/share.png')), await readFile('public/share.png'))
})
