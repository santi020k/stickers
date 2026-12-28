import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { unzipSync } from 'fflate'
import packs from '../src/data/packs.json' with { type: 'json' }

test('the offline review includes every original, escapes captions and uses active character references', async context => {
  const cwd = await mkdtemp(join(tmpdir(), 'sticker-review-'))
  context.after(() => rm(cwd, { recursive: true, force: true }))
  await symlink(resolve('public'), join(cwd, 'public'), 'dir')
  await mkdir(join(cwd, 'src/data'), { recursive: true })
  const copy = structuredClone(packs)
  copy[0].stickers[0].es = '<test & "caption">'
  await writeFile(join(cwd, 'src/data/packs.json'), JSON.stringify(copy))
  execFileSync(process.execPath, [resolve('scripts/review-stickers.mjs')], { cwd })
  const dir = join(cwd, '.work/sticker-review')
  const html = await readFile(join(dir, 'index.html'), 'utf8')
  assert.ok(html.includes('&lt;test &amp; &quot;caption&quot;&gt;'))
  assert.ok(!html.includes('<test &'))
  const sheet = html.slice(html.indexOf('<section id="sheet">'), html.indexOf('<section id="matches">'))
  assert.equal(sheet.match(/<article id=/gu)?.length, packs.flatMap(pack => pack.stickers).length)
  const references = html.slice(html.indexOf('<section id="references">'), html.indexOf('<section id="sheet">'))
  assert.equal(references.match(/<img /gu)?.length, 18)
  const link = /<a href="([a-f0-9]+\.webp)"/u.exec(sheet)
  const archive = unzipSync(await readFile(`public/downloads/${packs[0].id}.wastickers`))
  assert.deepEqual(await readFile(join(dir, link[1])), Buffer.from(archive['001.webp']))
})
