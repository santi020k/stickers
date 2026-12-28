// Check both incremental planners offline with the fixtures bundled next to their configs.
// The Quality CLI answers every GitHub API call with synthetic data and runs no repository commands.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

for (const [workflow, job] of [
  ['ci', 'web'],
  ['lighthouse', 'measure']
]) {
  const result = spawnSync(
    'quality',
    [
      'ci',
      'incremental',
      'test',
      '--config',
      `.github/incremental-${workflow}.json`,
      '--fixtures',
      `.github/incremental-${workflow}.fixtures.json`
    ],
    { stdio: 'inherit' }
  )
  if (result.error) throw result.error
  assert.equal(result.status, 0, workflow)

  // Only a successful plan that chose reuse can justify a skipped job.
  const gate = (selected, plan = 'success') => {
    const needs = {
      plan: { result: plan, outputs: { jobs: JSON.stringify({ [job]: selected }) } },
      [job]: { result: 'skipped' }
    }
    const check = spawnSync('quality', ['ci', 'incremental', 'gate'], {
      env: { ...process.env, INCREMENTAL_CI_NEEDS: JSON.stringify(needs) },
      encoding: 'utf8'
    })
    if (check.error) throw check.error
    return check.status
  }
  assert.equal(gate(false), 0)
  assert.equal(gate(true), 1)
  assert.equal(gate(false, 'failure'), 1)
}
