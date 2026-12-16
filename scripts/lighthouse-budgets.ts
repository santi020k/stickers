export const routes = ['/', '/en/', '/packs/zero/', '/packs/el-consejo/', '/en/packs/modo-ci/']
export const numberOfRuns = 3

const budgets = [
  { id: 'accessibility', minimum: 0.95 },
  { id: 'best-practices', minimum: 0.95 },
  { id: 'performance', minimum: 0.9 },
  { id: 'seo', minimum: 0.95 },
  { id: 'cumulative-layout-shift', maximum: 0.1 },
  { id: 'largest-contentful-paint', maximum: 2500 },
  { id: 'total-blocking-time', maximum: 200 }
] as const

interface Measurements {
  categories: Record<string, { score: number | null } | undefined>
  audits: Record<string, { numericValue?: number } | undefined>
  runtimeError?: { message: string }
}

export function evaluateBudgets(reports: readonly Measurements[]) {
  if (reports.length !== numberOfRuns) throw new Error(`Expected ${numberOfRuns} Lighthouse runs.`)
  for (const report of reports) {
    if (report.runtimeError) throw new Error(`Lighthouse failed to navigate. ${report.runtimeError.message}`)
  }

  // Match El Culto's optimistic aggregation. Each metric must be present on every run.
  return budgets.map(budget => {
    const minimum = 'minimum' in budget
    const id = budget.id
    const values = reports.map(report => {
      const value = minimum ? report.categories[id]?.score : report.audits[id]?.numericValue
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`Missing or invalid Lighthouse measurement for ${id}.`)
      }

      return value
    })
    const actual = minimum ? Math.max(...values) : Math.min(...values)
    const expected = minimum ? budget.minimum : budget.maximum

    return {
      id,
      values,
      actual,
      expected,
      operator: minimum ? '>=' : '<=',
      passed: minimum ? actual >= expected : actual <= expected
    }
  })
}
