import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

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
    spawnSync(
      'quality',
      ['deploy', 'artifact', command, 'dist', '--require', 'en/index.html', '--require', 'catalog.json'],
      {
        cwd,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, GITHUB_SHA: revision, GITHUB_RUN_ID: '123', GITHUB_OUTPUT: output, ...env }
      }
    )
  const result = run('create')
  assert.equal(result.status, 0, result.stderr)
  const digest = readFileSync(output, 'utf8').trim().slice('digest='.length)
  assert.match(digest, /^[a-f0-9]{64}$/u)
  const verify = (env, location) => run('verify', { QUALITY_ARTIFACT_DIGEST: digest, ...env }, location)
  return { directory, site, verify }
}

test('a deployment retry uses the exact files, revision and run verified by the build', context => {
  const { directory, site, verify } = fixture(context)
  const retry = join(directory, 'retry')
  cpSync(site, join(retry, 'dist'), { recursive: true })
  const result = verify({ GITHUB_RUN_ATTEMPT: '2' }, retry)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(verify({ GITHUB_SHA: 'b'.repeat(40) }).status, 2)
  assert.equal(verify({ GITHUB_RUN_ID: '124' }).status, 2)
  assert.equal(verify({ QUALITY_ARTIFACT_DIGEST: '' }).status, 2)
})

test('a deployment refuses changed pages, extra files, symlinks and missing content', context => {
  const { site, verify } = fixture(context)
  const extra = join(site, '.extra')
  writeFileSync(extra, 'extra')
  assert.equal(verify().status, 2)
  rmSync(extra)
  symlinkSync('index.html', extra)
  assert.match(verify().stderr, /unsupported artifact entry/u)
  rmSync(extra)
  writeFileSync(join(site, 'en/index.html'), 'Changed')
  assert.equal(verify().status, 2)
  rmSync(join(site, 'catalog.json'))
  assert.match(verify().stderr, /missing artifact file/u)
})
