// Supply the standalone planner from the pinned Quality checkout. No API access is needed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { loadConfig, plan, gate } = await import(pathToFileURL(process.argv[2]).href)
const checks = []
const repository = 'example/stickers'
const previous = 'a'.repeat(40)
const base = 'b'.repeat(40)
const context = {
  eventName: 'pull_request',
  repository,
  headRepo: repository,
  headRef: 'topic',
  number: 3,
  runId: 99,
  baseSha: base,
  headSha: 'c'.repeat(40),
  labels: []
}

for (const [workflow, id] of [
  ['ci', 'web'],
  ['lighthouse', 'measure']
]) {
  const file = `.github/incremental-${workflow}.json`
  const config = loadConfig(
    JSON.parse(readFileSync(file, 'utf8')),
    JSON.parse(readFileSync('quality-impact.json', 'utf8'))
  )
  const pr = { number: 3, base: { sha: base }, head: { sha: previous } }
  const run = {
    id: 98,
    path: `.github/workflows/${config.workflow}`,
    event: 'pull_request',
    created_at: new Date().toISOString(),
    head_branch: 'topic',
    head_repository: { full_name: repository },
    head_sha: previous,
    pull_requests: [pr]
  }
  const name = id === 'web' ? 'Repository verification' : 'measure'
  const check = async (expected, { filename = 'README.md', conclusion = 'success', prior = pr, event = {} } = {}) => {
    const api = path => {
      if (path.includes('/runs?')) return { workflow_runs: [{ ...run, pull_requests: [prior] }] }
      if (path.includes('/jobs?')) return { jobs: [{ name, conclusion, head_sha: previous }] }
      if (!filename) throw new Error('offline')
      return { status: 'ahead', files: [typeof filename === 'string' ? { filename } : filename] }
    }
    const result = await plan({ config, context: { ...context, ...event }, api, inputs: [file] })
    assert.equal(result.jobs[id], expected, JSON.stringify({ result, filename, conclusion }))
  }

  checks.push(check(false))
  checks.push(check(id === 'web', { filename: 'scripts/packs.test.mjs' }))
  checks.push(check(id === 'web', { filename: 'tests/example.ts' }))
  for (const filename of [
    'src/data/packs.json',
    'public/share.png',
    'scripts/generate-og-images.mjs',
    'pnpm-lock.yaml',
    '.node-version',
    file,
    run.path,
    'unknown.config',
    null,
    { filename: 'README.md', status: 'renamed', previous_filename: 'src/data/file.ts' }
  ]) {
    checks.push(check(true, { filename }))
  }
  for (const conclusion of ['failure', 'cancelled', 'skipped', null]) checks.push(check(true, { conclusion }))
  checks.push(check(true, { prior: { ...pr, number: 4 } }))
  checks.push(check(true, { prior: { ...pr, base: { sha: previous } } }))
  for (const event of [{ eventName: 'push' }, { labels: ['ci:full'] }, { headRef: 'other' }])
    checks.push(check(true, { event }))

  const needs = selected => ({
    plan: { result: 'success', outputs: { jobs: JSON.stringify({ [id]: selected }) } },
    [id]: { result: 'skipped' }
  })
  assert.deepEqual(gate(needs(false)), [])
  assert.ok(gate(needs(true)).length)
  assert.ok(gate({ ...needs(false), plan: { result: 'failure' } }).length)
}

await Promise.all(checks)
