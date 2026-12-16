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
  --site) ;;
  *) echo "Usage: pnpm run verify [--site]" >&2; exit 2 ;;
esac

pnpm run build
pnpm run check:og
# Playwright sets FORCE_COLOR for the server and workers. Passing both flags
# makes Node warn before each process starts.
unset NO_COLOR
pnpm run test:e2e
