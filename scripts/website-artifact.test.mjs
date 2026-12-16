import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./website-artifact.mjs', import.meta.url))
const revision = 'a'.repeat(40)

const fixture = context => {
  const directory = mkdtempSync(join(tmpdir(), 'stickers-artifact-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const site = join(directory, 'dist')
  mkdirSync(join(site, 'en'), { recursive: true })
  writeFileSync(join(site, 'index.html'), 'Inicio')
  writeFileSync(join(site, 'en/index.html'), 'Home')
  writeFileSync(join(site, 'catalog.json'), '{}')
  const output = join(directory, 'output')
  const run = (command, env, cwd = directory) =>
    spawnSync(process.execPath, [script, command], {
      cwd,
      encoding: 'utf8',
      env: { GITHUB_SHA: revision, GITHUB_RUN_ID: '123', GITHUB_OUTPUT: output, ...env }
    })
  const result = run('create')
  assert.equal(result.status, 0, result.stderr)
  const digest = readFileSync(output, 'utf8').trim().slice('digest='.length)
  assert.match(digest, /^[a-f0-9]{64}$/u)
  const verify = (env, location) => run('verify', { WEBSITE_BUILD_DIGEST: digest, ...env }, location)
  return { directory, site, verify }
}

test('a deployment retry uses the exact files, revision and run verified by the build', context => {
  const { directory, site, verify } = fixture(context)
  const retry = join(directory, 'retry')
  cpSync(site, join(retry, 'dist'), { recursive: true })
  const result = verify({ GITHUB_RUN_ATTEMPT: '2' }, retry)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(verify({ GITHUB_SHA: 'b'.repeat(40) }).status, 1)
  assert.equal(verify({ GITHUB_RUN_ID: '124' }).status, 1)
  assert.equal(verify({ WEBSITE_BUILD_DIGEST: '' }).status, 1)
})

test('a deployment refuses changed pages, extra files, symlinks and missing content', context => {
  const { site, verify } = fixture(context)
  const extra = join(site, '.extra')
  writeFileSync(extra, 'extra')
  assert.equal(verify().status, 1)
  rmSync(extra)
  symlinkSync('index.html', extra)
  assert.match(verify().stderr, /Unsupported website entry/u)
  rmSync(extra)
  writeFileSync(join(site, 'en/index.html'), 'Changed')
  assert.equal(verify().status, 1)
  rmSync(join(site, 'catalog.json'))
  assert.match(verify().stderr, /Missing website file/u)
})
