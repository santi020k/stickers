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
- `public/share.png` is the original social image. Run `pnpm run generate:og` after changing
  it and include the generated `public/og/manifest.json` with the update.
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
