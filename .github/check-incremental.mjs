// Check both incremental planners offline with the fixtures bundled next to their configs.
// Only synthetic history from the CLI fixtures or a loopback server is used.
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

const repository = 'example/stickers'
const previous = 'a'.repeat(40)
const base = 'b'.repeat(40)
const pr = {
  number: 7,
  head: { sha: 'c'.repeat(40), ref: 'topic', repo: { full_name: repository } },
  base: { sha: base }
}

for (const workflow of ['ci', 'lighthouse']) {
  const config = `.github/incremental-${workflow}.json`
  const { jobs, baseFromRunName } = JSON.parse(readFileSync(config, 'utf8'))
  assert.equal(baseFromRunName, true)
  const path = `.github/workflows/${workflow}.yml`
  const source = readFileSync(path, 'utf8')
  const title = source.match(/^run-name: (.+)$/mu)?.[1]
  // The run title prefix is the human-readable label each workflow shows in the Actions list.
  const workflowName = workflow === 'ci' ? 'Check Stickers' : 'Measure website performance'
  assert.equal(
    title,
    `\${{ github.event_name == 'pull_request' && format('${workflowName} · PR {0} · base {1}', github.event.pull_request.number, github.event.pull_request.base.sha) || '${workflowName}' }}`,
    path
  )
  const display = `${workflowName} · PR 7 · base ${base}`
  const result = spawnSync(
    'quality',
    ['ci', 'incremental', 'test', '--config', config, '--fixtures', `.github/incremental-${workflow}.fixtures.json`],
    { stdio: 'inherit' }
  )
  if (result.error) throw result.error
  assert.equal(result.status, 0, workflow)

  // Only a successful plan that chose reuse can justify a skipped job.
  const gate = (selected, plan = 'success', outcome = 'skipped') => {
    const selection = Object.fromEntries(Object.keys(jobs).map(id => [id, id === selected]))
    const needs = {
      plan: { result: plan, outputs: { jobs: JSON.stringify(selection) } },
      ...Object.fromEntries(Object.keys(jobs).map(id => [id, { result: id === selected ? outcome : 'skipped' }]))
    }
    const check = spawnSync('quality', ['ci', 'incremental', 'gate'], {
      env: { ...process.env, INCREMENTAL_CI_NEEDS: JSON.stringify(needs) },
      encoding: 'utf8'
    })
    if (check.error) throw check.error
    return check.status
  }
  assert.equal(gate(null), 0)
  assert.equal(gate(null, 'failure'), 1)
  assert.equal(gate(null, 'cancelled'), 1)
  for (const id of Object.keys(jobs)) {
    assert.equal(gate(id, 'success', 'success'), 0, id)
    for (const outcome of ['skipped', 'cancelled', 'failure']) {
      assert.equal(gate(id, 'success', outcome), 1, id)
    }
  }

  // Native scenarios always supply matching history. Exercise the CLI's history lookup
  // with current PR metadata attached to a run that actually tested an older head.
  const all = Object.keys(jobs)
  const fresh = workflow === 'ci' ? ['checks'] : []
  const retry = workflow === 'ci' ? ['checks', 'web'] : ['measure']
  const run = {
    id: 1,
    event: 'pull_request',
    path,
    head_sha: previous,
    head_branch: pr.head.ref,
    head_repository: pr.head.repo,
    created_at: new Date().toISOString(),
    pull_requests: [pr]
  }
  const cases = [
    ['matching base', display, 'success', fresh],
    ['different base', display.replace(base, previous), 'success', all],
    ['missing base', 'old workflow', 'success', all],
    ['malformed suffix', `${display} extra`, 'success', all],
    ['no history', null, 'success', all],
    ['unavailable API', display, 'success', all, true],
    ['cancelled job', display, 'cancelled', retry],
    ['failed job', display, 'failure', retry]
  ]
  for (const [label, titleValue, outcome, expected, unavailable = false] of cases) {
    test(`${workflow} / ${label}`, async t => {
      const dir = mkdtempSync(join(tmpdir(), 'stickers-plan-'))
      t.after(() => rmSync(dir, { recursive: true, force: true }))
      const event = join(dir, 'event.json')
      const output = join(dir, 'output')
      writeFileSync(event, JSON.stringify({ pull_request: pr }))
      const records = ['Browser (chromium)', 'Browser (mobile-safari)', 'Unit and type checks', 'measure'].map(
        name => ({
          name,
          status: 'completed',
          head_sha: previous,
          conclusion: name === 'measure' || name === 'Browser (mobile-safari)' ? outcome : 'success',
          steps: ['Repository and catalog tests', 'Astro type checking'].map(step => ({
            name: step,
            status: 'completed',
            conclusion: 'success'
          }))
        })
      )
      const server = createServer((request, response) => {
        const url = request.url
        if (unavailable) {
          response.writeHead(503).end()
        } else if (url.includes('/runs?')) {
          response.end(JSON.stringify({ workflow_runs: titleValue ? [{ ...run, display_title: titleValue }] : [] }))
        } else if (url.includes('/jobs?')) {
          response.end(JSON.stringify({ total_count: records.length, jobs: records }))
        } else if (url.includes(`/compare/${previous}...${pr.head.sha}`)) {
          response.end(JSON.stringify({ status: 'ahead', files: [{ filename: 'README.md' }] }))
        } else {
          response.writeHead(404).end()
        }
      })
      server.listen(0, '127.0.0.1')
      t.after(() => {
        server.close()
      })
      await once(server, 'listening')
      const { stdout } = await promisify(execFile)('quality', ['ci', 'incremental', 'plan', '--config', config], {
        env: {
          PATH: process.env.PATH,
          GITHUB_REPOSITORY: repository,
          GITHUB_RUN_ID: '2',
          GITHUB_EVENT_NAME: 'pull_request',
          GITHUB_EVENT_PATH: event,
          GITHUB_OUTPUT: output,
          GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
          GITHUB_TOKEN: 'fixture'
        }
      })
      const report = readFileSync(output, 'utf8')
      assert.equal(report.includes('full=true'), unavailable, stdout)
      const selected = JSON.parse(report.match(/^jobs=(.+)$/mu)[1])
      assert.deepEqual(selected, Object.fromEntries(all.map(id => [id, expected.includes(id)])), stdout)
    })
  }
}
