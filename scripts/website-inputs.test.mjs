import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const guard = fileURLToPath(new URL('./website-inputs.sh', import.meta.url))
const prepush = fileURLToPath(new URL('./prepush.sh', import.meta.url))

test('the deployment plan and retry check ignore the same documentation', () => {
  // `quality deploy` skips these paths, so the scripts must not treat them as website changes either.
  const quality = readFileSync(new URL('../quality.yml', import.meta.url), 'utf8')
  const ignored = quality.split('\n  ignore:\n')[1].split('\n  targets:')[0]
  const documentation = [...ignored.matchAll(/^ {4}- (README\.md|AGENTS\.md|docs\/\*\*)$/gmu)].map(match => match[1])
  const actual = [...readFileSync(guard, 'utf8').matchAll(/':\(exclude\)([^']+)'/gu)].map(match => match[1])
  assert.deepEqual(actual.sort(), ['AGENTS.md', 'README.md', 'docs/**'])
  assert.deepEqual(documentation.sort(), actual)
})

test('a shallow retry accepts newer docs but rejects a changed website or unavailable revision', context => {
  // Keep the two local fixtures isolated from the calling repository and any active Git hooks.
  const directory = mkdtempSync(join(tmpdir(), 'stickers-inputs-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  const upstream = join(directory, 'fixture')
  const checkout = join(directory, 'checkout')
  const env = {
    HOME: directory,
    PATH: process.env.PATH,
    GIT_CONFIG_SYSTEM: '/dev/null',
    GIT_CONFIG_GLOBAL: '/dev/null'
  }
  const git = (...args) => execFileSync('git', args, { cwd: upstream, env, encoding: 'utf8', stdio: 'pipe' }).trim()
  const addRevision = (...paths) => {
    for (const path of paths) {
      mkdirSync(dirname(join(upstream, path)), { recursive: true })
      writeFileSync(join(upstream, path), 'fixture')
    }
    git('add', '--', ...paths)
    git('commit', '-qm', 'test: update fixture')
    return git('rev-parse', 'HEAD')
  }
  const check = revision =>
    spawnSync('bash', [guard], { cwd: checkout, encoding: 'utf8', env: { ...env, GITHUB_SHA: revision } })
  // Record the hook's commands without invoking Quality recursively.
  writeFileSync(join(directory, 'pnpm'), '#!/bin/sh\necho "$*"\n', { mode: 0o755 })
  const push = (base, head) =>
    execFileSync('bash', [prepush], {
      cwd: upstream,
      encoding: 'utf8',
      stdio: 'pipe',
      env: { ...env, PATH: `${directory}:${env.PATH}`, QUALITY_PUSH_BASE: base, QUALITY_PUSH_HEAD: head }
    }).trim()

  mkdirSync(upstream)
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Fixture')
  git('config', 'user.email', 'fixture@example.test')
  const original = addRevision('index.html')
  git('clone', '--no-local', '--depth=1', upstream, checkout)
  assert.equal(check(original).status, 0)
  const docs = addRevision('README.md', 'AGENTS.md', 'docs/setup.md')
  const suite = 'run quality --no-cache\nrun lighthouse'
  assert.equal(push(original, docs), suite)
  assert.equal(push('', docs), suite)
  assert.equal(push(original, ''), suite)
  assert.equal(push('missing', docs), suite)
  assert.equal(check(original).status, 0)
  assert.notEqual(check('missing').status, 0)
  const latest = addRevision('src/pages/index.astro', 'public/downloads/test.wastickers')
  assert.equal(push(original, latest), suite)
  const stale = check(original)
  assert.equal(stale.status, 1)
  assert.deepEqual(stale.stdout.trim().split('\n'), ['public/downloads/test.wastickers', 'src/pages/index.astro'])
  assert.equal(check(latest).status, 0)
  assert.equal(push(latest, addRevision('new-file')), suite)
})

test('a failed quality gate stops the push before Lighthouse', context => {
  const directory = mkdtempSync(join(tmpdir(), 'stickers-push-'))
  context.after(() => rmSync(directory, { recursive: true, force: true }))
  writeFileSync(join(directory, 'pnpm'), '#!/bin/sh\necho "$*"\nexit 17\n', { mode: 0o755 })
  const result = spawnSync('bash', [prepush], {
    cwd: directory,
    encoding: 'utf8',
    env: { PATH: `${directory}:${process.env.PATH}` }
  })
  assert.equal(result.status, 17)
  assert.equal(result.stdout.trim(), 'run quality --no-cache')
})
