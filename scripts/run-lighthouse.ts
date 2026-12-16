import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { preview } from 'astro'
import { killAll, launch } from 'chrome-launcher'
import lighthouse, { desktopConfig, generateReport } from 'lighthouse'
import { evaluateBudgets, numberOfRuns, routes } from './lighthouse-budgets.ts'

const root = new URL('../', import.meta.url)
const output = new URL('.lighthouseci/', root)

async function auditRoute(route: string, serverPort: number, chromePort: number) {
  const url = new URL(route, `http://127.0.0.1:${serverPort}`).href
  const name = route.split('/').filter(Boolean).join('-') || 'home'
  // Run one audit at a time because the tests share a Chrome instance.
  const runs = await Array.fromAsync({ length: numberOfRuns }, async (_, index) => {
    const run = index + 1
    console.log(`Lighthouse ${route} run ${run}/${numberOfRuns}`)
    const result = await lighthouse(url, { port: chromePort, logLevel: 'error' }, desktopConfig)
    if (!result) throw new Error(`Lighthouse returned no result for ${route}.`)

    const jsonPath = `${name}-${run}.report.json`
    const htmlPath = `${name}-${run}.report.html`
    await Promise.all([
      writeFile(new URL(jsonPath, output), JSON.stringify(result.lhr, null, 2)),
      writeFile(new URL(htmlPath, output), generateReport(result.lhr, 'html'))
    ])

    return { report: result.lhr, entry: { route, run, jsonPath, htmlPath } }
  })

  const assertions = evaluateBudgets(runs.map(run => run.report)).map(result => ({ route, ...result }))
  for (const { id, passed, actual, operator, expected } of assertions) {
    console.log(`${passed ? 'PASS' : 'FAIL'} ${route} ${id} ${actual} ${operator} ${expected}`)
  }

  return { assertions, manifest: runs.map(run => run.entry) }
}

await rm(output, { recursive: true, force: true })
await mkdir(output, { recursive: true })

// Use a dedicated local preview to avoid auditing a different checkout.
const server = await preview({ root: fileURLToPath(root), server: { host: '127.0.0.1', port: 0 } })

try {
  const chromePath = process.env.CHROME_PATH
  const chrome = await launch({
    chromeFlags: ['--headless=new'],
    ...(chromePath ? { chromePath } : {})
  })
  const results = await Array.fromAsync(routes, route => auditRoute(route, server.port, chrome.port))
  const assertions = results.flatMap(result => result.assertions)
  const manifest = results.flatMap(result => result.manifest)
  await Promise.all([
    writeFile(new URL('assertion-results.json', output), JSON.stringify(assertions, null, 2)),
    writeFile(new URL('manifest.json', output), JSON.stringify(manifest, null, 2))
  ])

  if (assertions.some(result => !result.passed)) {
    throw new Error('Lighthouse budgets failed. See .lighthouseci/assertion-results.json.')
  }
} finally {
  // The launcher tracks this process's instances even when launch fails partway through.
  const errors = killAll()
  await server.stop()
  if (errors.length) {
    console.error(new AggregateError(errors, 'Could not stop Chrome.'))
    process.exitCode = 1
  }
}
