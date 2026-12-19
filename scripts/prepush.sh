#!/usr/bin/env bash
set -euo pipefail

# Quality exports both revisions only for a clean, single fast-forward push.
# Unknown inputs and Git errors must keep the full build and browser suite.
if [[ -n "${QUALITY_PUSH_BASE:-}" && -n "${QUALITY_PUSH_HEAD:-}" ]] &&
  git diff --quiet --no-renames "$QUALITY_PUSH_BASE" "$QUALITY_PUSH_HEAD" -- \
    . ':(exclude)README.md' ':(exclude)AGENTS.md' ':(exclude)docs/**'; then
  pnpm run check:privacy --source-only
  exec pnpm run quality --changed "$QUALITY_PUSH_BASE" --exclude site,og-audit
fi

exec pnpm run quality
