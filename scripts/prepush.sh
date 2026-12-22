#!/usr/bin/env bash
set -euo pipefail

# Lighthouse must exercise the fresh production build that passed the browser suite.
pnpm run quality --no-cache
exec pnpm run lighthouse
