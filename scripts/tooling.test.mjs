import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { check, exitCode } from '@santi020k/pawl'

const workspace = async context => {
  const dir = await mkdtemp(join(tmpdir(), 'stickers-tooling-'))
  context.after(() => rm(dir, { force: true, recursive: true }))
  return dir
}

test('Pawl detects a broken import and an inaccessible Astro link with the shared policy', async context => {
  const root = await workspace(context)
  await mkdir(join(root, '.pawl'))
  const inputs = [
    '.gitignore',
    'wrangler.jsonc',
    'package.json',
    'pnpm-workspace.yaml',
    'pawl.config.mjs',
    'biome.json',
    '.pawl/biome-overrides.json'
  ]
  await Promise.all(inputs.map(file => copyFile(file, join(root, file))))
  await symlink(join(process.cwd(), 'node_modules'), join(root, 'node_modules'), 'junction')
  const files = [join(root, 'broken.ts'), join(root, 'page.astro')]
  await writeFile(files[0], "import './missing.ts'\n")
  await writeFile(files[1], '---\ndebugger\n---\n<a href="/"></a>\n')
  const result = await check({ root, files })
  assert.equal(result.maxWarnings, 0)
  assert.equal(exitCode(result, true), 1, JSON.stringify(result.findings))
  const rules = new Set(result.findings.map(finding => finding.engineRule))
  for (const rule of ['correctness/noUnresolvedImports', 'suspicious/noDebugger', 'a11y/useAnchorContent']) {
    assert.ok(rules.has(rule), rule)
  }
})

test('the commit check accepts a Conventional Commit and rejects an unstructured title', () => {
  const validate = input => spawnSync('pnpm', ['run', 'commit:check'], { input, encoding: 'utf8' })
  const valid = validate('test(gallery): verify the sticker archive')
  assert.equal(valid.status, 0, valid.stderr)
  assert.equal(JSON.parse(valid.stdout).valid, true)
  const invalid = validate('update stickers')
  assert.equal(invalid.status, 1)
  assert.equal(JSON.parse(invalid.stdout).valid, false)
})

test('Astro and the metadata audit share one validated origin with an optional public fallback', async context => {
  const cwd = await workspace(context)
  const config = new URL('./site-url.mjs', import.meta.url).href
  const script = `import { siteUrl } from '${config}'; console.log(siteUrl)`
  const origin = env =>
    spawnSync(process.execPath, ['--input-type=module', '--eval', script], { cwd, env, encoding: 'utf8' })
  assert.equal(origin({}).stdout.trim(), 'https://stickers.santi020k.com')
  await writeFile(join(cwd, '.env'), 'PUBLIC_SITE_URL=https://preview.example.org/\n')
  assert.equal(origin({}).stdout.trim(), 'https://preview.example.org')
  assert.equal(origin({ SITE_URL: 'https://site.example.org' }).stdout.trim(), 'https://site.example.org')
  assert.notEqual(origin({ SITE_URL: 'https://example.org/path' }).status, 0)
})

test('CI, deployment and the local CLI use the same pinned Quality release', async () => {
  const version = (await readFile('.quality-version', 'utf8')).trim()
  const directory = '.github/workflows'
  const names = (await readdir(directory)).filter(name => /\.ya?ml$/u.test(name))
  const workflows = await Promise.all(names.map(name => readFile(join(directory, name), 'utf8')))
  const ci = workflows.join('\n')
  const refs = [...ci.matchAll(/uses: santi020k\/quality(?:\/(?:actions|\.github\/workflows)\/[\w.-]+)?@(\S+)(.*)/gu)]
  const revision = refs[0]?.[1]
  assert.match(revision, /^[a-f0-9]{40}$/u)
  for (const [, sha, comment] of refs) {
    assert.equal(sha, revision)
    assert.equal(comment.trim(), `# v${version}`)
  }
  for (const workflow of workflows.filter(source => source.includes('uses: santi020k/quality@'))) {
    assert.equal(workflow.match(/\bversion: v(\S+)/u)?.[1], version)
  }
  // The hooks and `pnpm exec quality` run the development dependency, and jobs without an install
  // use the composite action that reads .quality-version.
  const { devDependencies, packageManager } = JSON.parse(await readFile('package.json', 'utf8'))
  const policy = JSON.parse(await readFile('quality-readiness.json', 'utf8'))
  const versions = Object.fromEntries(policy.tools.map(tool => [tool.name, tool.version]))
  assert.equal(versions.quality, version)
  assert.equal(versions.node, (await readFile('.node-version', 'utf8')).trim())
  assert.equal(`pnpm@${versions.pnpm}`, packageManager)
  assert.equal(devDependencies['@santi020k/quality'], version)
  assert.ok(ci.includes(`uses: santi020k/quality/actions/setup-quality@${revision}`))
  assert.ok(!ci.includes('uses: ./.github/actions/setup-quality'))
})

test('CI installs a single browser per lane and production verifies both without cache', async () => {
  const ci = await readFile('.github/workflows/ci.yml', 'utf8')
  const deployment = await readFile('.github/workflows/deploy-web.yml', 'utf8')
  const [build, deploy] = deployment.split('\n  deploy:\n')
  const web = ci.split('\n  web:\n')[1].split('\n  plan:\n')[0]
  for (const job of [web, build]) {
    const steps = job.split('\n      - ')
    const setup = steps.findIndex(step => step.includes('uses: santi020k/quality/actions/setup-pnpm@'))
    const action = job === web ? '/actions/impact-jobs@' : '@'
    const verify = steps.findIndex(step => step.includes(`uses: santi020k/quality${action}`))
    assert.ok(setup >= 0 && verify > setup)
    assert.match(steps[setup], /node-version-file: "?\.node-version"?/u)
    assert.ok(steps[setup].includes(`PLAYWRIGHT_BROWSERS_PATH: \${{ runner.temp }}/ms-playwright`))
    if (job === web) {
      assert.ok(steps[setup].includes(`playwright-browsers: \${{ matrix.browser }}`))
      assert.ok(steps[verify].includes(`PLAYWRIGHT_PROJECT: \${{ matrix.project }}`))
      assert.ok(steps[verify].includes('command: run'))
    } else {
      assert.ok(steps[setup].includes('playwright-browsers: chromium webkit'))
      assert.ok(steps[verify].includes('changed-only: "false"'))
      assert.ok(steps[verify].includes('require-checks: "true"'))
    }
    assert.doesNotMatch(job, /playwright install/u)
  }
  assert.ok(ci.includes('quality-cache: "true"'))
  assert.ok(ci.includes(`quality-cache-path: \${{ runner.temp }}/quality-cache`))
  assert.ok(ci.includes('quality-cache-key: stickers-ci'))
  assert.ok(ci.includes('quality-cache-save: default-branch'))
  assert.ok(ci.includes('pnpm exec quality cache prune'))
  assert.doesNotMatch(deployment, /quality-cache/u)
  assert.ok(build.includes('no-cache: "true"'))
  assert.doesNotMatch(deploy, /playwright-browsers|pnpm run build/u)
})

test('CI maps every graph node once and gates the selected lanes and steps', async () => {
  const ci = await readFile('.github/workflows/ci.yml', 'utf8')
  const { jobs, impact } = JSON.parse(await readFile('.github/incremental-ci.json', 'utf8'))
  const { nodes } = JSON.parse(await readFile(impact, 'utf8'))
  assert.deepEqual(
    Object.values(jobs)
      .flatMap(job => job.nodes ?? [])
      .sort(),
    Object.keys(nodes).sort()
  )
  assert.deepEqual(nodes.browser.depends_on, ['website'])
  assert.ok(ci.includes(`jobs: \${{ steps.impact.outputs.jobs }}`))
  assert.ok(ci.includes(`needs: [plan, ${Object.keys(jobs).join(', ')}]`))
  assert.ok(ci.includes(`matrix: \${{ fromJSON(needs.plan.outputs.matrix).web }}`))
  assert.ok(ci.includes('fail-fast: false'))
  assert.ok(ci.includes(`name: Browser (\${{ matrix.project }})`))
  assert.deepEqual(
    Object.values(jobs.web.lanes).map(lane => lane.matrix),
    [
      { project: 'chromium', browser: 'chromium' },
      { project: 'mobile-safari', browser: 'webkit' }
    ]
  )
  for (const lane of Object.values(jobs.web.lanes)) assert.equal(lane.name, `Browser (${lane.matrix.project})`)
  for (const [id, step] of Object.entries(jobs.verify.steps)) {
    assert.ok(ci.includes(`name: ${step.name}\n        if: fromJSON(needs.plan.outputs.steps).verify.${id}`))
    assert.ok(ci.includes(`pnpm run quality --only ${id}`))
  }
})

test('only the verified artifact publish step receives and checks production credentials', async () => {
  const workflow = await readFile('.github/workflows/deploy-web.yml', 'utf8')
  const [build, deploy] = workflow.split('\n  deploy:\n')
  assert.match(deploy, /environment:\s+name: production/u)
  const steps = deploy.split('\n      - ')
  const verify = steps.findIndex(step => step.includes('quality deploy artifact verify dist'))
  const publish = steps.findIndex(step => step.includes('quality deploy run --target web --skip-build'))
  assert.ok(verify >= 0 && publish > verify)
  const [upload] = steps.splice(publish, 1)
  assert.doesNotMatch([build, ...steps].join('\n'), /secrets\.CLOUDFLARE_/u)
  const guards = upload.split('quality deploy run')[0]
  for (const key of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']) {
    assert.ok(upload.includes(`${key}: \${{ secrets.${key} }}`))
    assert.ok(guards.includes(`\${${key}:?`))
  }
  // The target uploads the verified directory, and the deployment checks the public pages and revision.
  const quality = await readFile('quality.yml', 'utf8')
  assert.match(
    quality,
    /wrangler pages deploy dist\s+--project-name="\$\{CLOUDFLARE_PAGES_PROJECT_NAME:-stickers\}"\s+--branch=main/u
  )
  assert.ok(quality.includes('revision_file: dist/release.json'))
  assert.match(quality, /revision_url: https:\/\/stickers\.santi020k\.com\/release\.json/u)
})

test('PR builds and production inspect the sitemap with the same OG version', async () => {
  const { scripts, devDependencies } = JSON.parse(await readFile('package.json', 'utf8'))
  const deployment = await readFile('.github/workflows/deploy-web.yml', 'utf8')
  const inspection = deployment.split('\n  inspect:\n')[1]
  assert.ok(scripts.postbuild.includes('pnpm run inspect:metadata'))
  assert.equal(scripts['inspect:metadata'], 'node scripts/inspect-metadata.mjs')
  assert.ok(inspection.includes(`og-version: ${devDependencies['@santi020k/og']}`))
  assert.ok(inspection.includes('sitemap: true'))
  assert.ok(inspection.includes('limit: 10000'))
  assert.ok(inspection.includes('fail-on-warnings: true'))
})
