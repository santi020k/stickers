# Stickers by Santi020k

This is a single Astro site. Use the Node.js version in `.node-version`, the pnpm
version in `package.json` and the native Quality release in `.quality-version`.
Run commands from the repository root.

## Gallery

- Keep Spanish at `/` and English at `/en/`. Update both languages when changing copy or routes.
- Preserve stable sticker IDs, the order of images in each archive and direct download links.
  Check `src/data/packs.json`, `src/data/sticker-maker.json` and `public/downloads/` together.
- Use Lumen Astro components for interface controls. Preserve keyboard access, focus indicators,
  reduced motion and the installation guide without JavaScript.
- Keep private chat and contact links out of the catalog, screenshots, test data and archives.
- `public/share.png` is the original social image for the home pages. `scripts/og-pack-card.mjs` draws
  one card per pack and language. Run `pnpm run generate:og` after changing either, look at the cards and
  include `public/og/` and `.og-cache.json` with the update.
- Modo Santi and Modo dev use the retired curled mustache art and carry `"deprecated": true`. Keep them
  published and downloadable as they are, but never add stickers to them or choose them for new work.
- Before each release with sticker changes, run `pnpm run review:stickers` and follow the
  [visual checklist](README.md#reviewing-stickers). Check the expression before reading the caption.
  Compare poses and meaning across packs, including near matches in both languages.
- Review every new or edited sticker at full size and at chat size before packaging it. Trace each arm
  and paw to its owner, check fingers and ears, and look for duplicated or fused parts where characters
  touch or hold objects. Recheck the exported WebP after corrections.
- Show `/thumbs/` copies in the grid. Keep `/stickers/<id>.webp` and the archives byte for byte, because
  previews, downloads and installed packs use them.
- Keep unrelated changes intact. Never commit secrets or include local work from `.work/`.

## Checks

Run the targeted tests first. Run `pnpm run quality` before handing off broad changes.
Quality runs `ci:check` and then `verify`. Keep that path free of calls back to Quality.
Standalone browser tests need a fresh `pnpm run build`.

- Maintain Pawl settings in `pawl.config.mjs`. Run `pnpm run lint:sync` and review both
  `biome.json` and `.pawl/biome-overrides.json`. Keep Astro template checks enabled.
- Keep warnings at zero. Fix diagnostics at their source. Preserve dependency audits, Knip,
  Tilde spelling checks (run `pnpm exec tilde install` once), actionlint, the social image audit
  and the WhatsApp privacy scan.
- Run `pnpm run lighthouse` after building when changing layout or asset loading.

## Commits and deployment

Quality manages all three Git hooks. Run `pnpm run hooks:status` to confirm installation.
Before a commit, inspect the staged changes and follow the [Commitprompt guide](.agents/skills/commitprompt/SKILL.md).
Use the repository's installed CLI through `pnpm exec commitprompt`. The commit-msg hook and CI
check messages with `quality commit check`, which reads `.commitlintrc.json`.
Releases use `quality release` and change files, and `quality deploy` deploys only a changed website.
Keep deployment secrets in the GitHub production environment. The [README](README.md) covers release
and deployment.

## Code quality

- Run `quality doctor` after changing quality tooling or `quality.yml`.
- Run `quality hooks status` after changing hook steps and `quality hooks install`
  once after cloning the repository. Use `quality pull` to run the pre-pull gate.
- Run `quality check --changed` for fast feedback while editing.
- Run the complete `quality check` before handoff.
- Treat every reported diagnostic as work to resolve.
- Use `quality fix` only when modifications are intended, then inspect its changes.
- Do not bypass configured checks or weaken `quality.yml` merely to obtain a passing result.
- Keep Git hook behavior in `quality.yml`; do not add a package-manager-specific hook manager.

## Pull requests

- Open or edit a pull request only when the user asks.
- Fill in the repository's pull request template, such as
  `.github/PULL_REQUEST_TEMPLATE.md`, and keep every heading.
- Write the summary from the branch itself, compared with its base branch, such as
  `git log --oneline origin/main..HEAD` and `git diff origin/main...HEAD`. Say what
  changed for users and why.
- When the repository has `quality-impact.json`, run
  `quality impact plan --base origin/main` to see which checks the change affects.
- Report a check as passed only after you see it pass on the final commit.
  List every other check as not run, with the reason.
- When `quality.yml` has a `release` section, run
  `quality release status --since origin/main`. Mention a change file only when one
  describes this change.
- Pass the body from a file, such as `gh pr create --body-file`, instead of inlining
  it in the command.

<!-- commitprompt:start -->
## Commit generation

- Inspect the repository instructions, status, staged diff, and unstaged diff
  before proposing a commit message.
- Do not stage files unless the user explicitly asks you to.
- Run `commitprompt types --json`, `commitprompt scopes --json`, and
  `commitprompt instructions --json` to load the repository rules.
- Pass string fields type, scope, subject, body, breaking and issues to
  `commitprompt format --json`, then validate
  the exact message with `commitprompt validate --json`.
- Only run `commitprompt commit --yes --json` when the user explicitly
  authorizes a commit. Never stage unrelated files or bypass Git hooks.
- Review messages generated by Zed or VS Code. The `commit-msg` hook is the
  final authority and rejected messages must be corrected, not forced through.
<!-- commitprompt:end -->

## Local browser check

Run `pnpm exec astro dev --ignore-lock --host 127.0.0.1 --port 4526` from the repository root. Open `http://127.0.0.1:4526` and confirm the page belongs to this checkout. The launch profile is in `.claude/launch.json`.

Live scripts check `.agents/guard-live.mjs` before running. Use the release workflow. A local override needs explicit approval for that exact action. Never persist the override.
