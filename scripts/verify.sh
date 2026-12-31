#!/usr/bin/env bash
set -euo pipefail

# Quality runs these checks as individual tasks. Keep the standalone entry
# points usable without the native CLI and without calling back into it.
case "${1:-}" in
  "")
    pnpm run test:ci
    pnpm run audit
    pnpm run spellcheck
    pnpm run knip
    pnpm run doctor
    pnpm run lint:config
    pnpm run lint
    pnpm run check
    ;;
  --site | --browser) ;;
  *) echo "Usage: pnpm run verify [--site|--browser]" >&2; exit 2 ;;
esac

# The impact graph builds on this runner before invoking the browser node.
if [[ "${1:-}" != --browser ]]; then
  pnpm run build
fi
pnpm run check:og
# Playwright sets FORCE_COLOR for the server and workers. Passing both flags
# makes Node warn before each process starts.
unset NO_COLOR
if [[ "${1:-}" == --browser && -n "${PLAYWRIGHT_PROJECT:-}" ]]; then
  pnpm run test:e2e --project="$PLAYWRIGHT_PROJECT"
else
  pnpm run test:e2e
fi
