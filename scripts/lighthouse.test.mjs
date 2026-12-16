import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateBudgets } from './lighthouse-budgets.ts'

const report = {
  categories: {
    accessibility: { score: 0.95 },
    'best-practices': { score: 0.95 },
    performance: { score: 0.9 },
    seo: { score: 0.95 }
  },
  audits: {
    'cumulative-layout-shift': { numericValue: 0.1 },
    'largest-contentful-paint': { numericValue: 2500 },
    'total-blocking-time': { numericValue: 200 }
  }
}

test('Lighthouse accepts the budget boundaries and uses the best result for each metric', () => {
  const slower = structuredClone(report)
  slower.categories.performance.score = 0.8
  slower.audits['total-blocking-time'].numericValue = 201
  const results = evaluateBudgets([slower, report, slower])
  assert.equal(results.length, 7)
  assert.ok(results.every(result => result.passed))
  const failed = evaluateBudgets([slower, slower, slower]).filter(result => !result.passed)
  assert.deepEqual(
    failed.map(result => result.id),
    ['performance', 'total-blocking-time']
  )
})

test('Lighthouse rejects partial runs, navigation failures and missing measurements', () => {
  const verify = changes => evaluateBudgets([report, { ...report, ...changes }, report])
  assert.throws(() => evaluateBudgets([report]), /Expected 3/u)
  assert.throws(() => verify({ runtimeError: { message: 'Network error' } }), /Network error/u)
  assert.throws(() => verify({ audits: {} }), /layout-shift/u)
  for (const score of [null, Number.NaN, -1]) {
    assert.throws(() => verify({ categories: { ...report.categories, seo: { score } } }), /seo/u)
  }
})
