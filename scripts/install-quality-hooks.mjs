import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

execFileSync('quality', ['hooks', 'install'], { stdio: 'inherit' })

// Quality launches the CLI on PATH. Git launched outside pnpm can otherwise
// select the system CLI, which may be pinned to a different major version.
if (existsSync('node_modules/.bin/quality')) {
  const hooks = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { encoding: 'utf8' }).trim()
  for (const event of ['commit-msg', 'pre-commit', 'pre-push']) {
    const file = join(hooks, event)
    const launcher = readFileSync(file, 'utf8')
    const command = 'exec quality --root '
    if (!launcher.includes('# Managed by quality.') || !launcher.includes(command)) {
      throw new Error(`Unexpected Quality launcher for ${event}`)
    }
    writeFileSync(file, launcher.replace(command, 'exec pnpm exec quality --root '))
  }
}
