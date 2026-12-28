// Check both incremental planners offline with the fixtures bundled next to their configs.
// The Quality CLI answers every GitHub API call with synthetic data and runs no repository commands.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

for (const workflow of ['ci', 'lighthouse']) {
  const config = `.github/incremental-${workflow}.json`
  const { jobs } = JSON.parse(readFileSync(config, 'utf8'))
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
  for (const id of Object.keys(jobs)) {
    assert.equal(gate(id, 'success', 'success'), 0, id)
    for (const outcome of ['skipped', 'cancelled', 'failure']) {
      assert.equal(gate(id, 'success', outcome), 1, id)
    }
  }
}
