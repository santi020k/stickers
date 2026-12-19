import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { generate } from '@santi020k/og'
import config from './generate-og-images.mjs'

test('the shared social card preserves the artwork and has a reproducible URL', async context => {
  const stagingDirectory = await mkdtemp(join(tmpdir(), 'stickers-og-'))
  context.after(() => rm(stagingDirectory, { recursive: true, force: true }))
  // The CLI owns the fingerprint, which also follows the config's imports. Ask it whether the committed
  // manifest is current instead of recomputing the version here, and run it without a previous build.
  const check = spawnSync('pnpm', ['exec', 'santi-og', 'check', '--config', 'scripts/generate-og-images.mjs'], {
    encoding: 'utf8'
  })
  assert.equal(check.status, 0, `Run pnpm run generate:og\n${check.stdout}${check.stderr}`)
  await generate(config, { stagingDirectory })

  const { url } = JSON.parse(await readFile('public/og/manifest.json', 'utf8')).routes['/'].images[0]
  assert.match(url, /^\/share\.png\?v=[a-f0-9]{12}$/u)
  assert.deepEqual(await readFile(join(stagingDirectory, 'default/share.png')), await readFile('public/share.png'))
})
