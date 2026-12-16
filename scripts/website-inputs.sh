#!/usr/bin/env bash
set -euo pipefail

# The checkout keeps no Git credentials. Use the read-only job token only for this fetch.
git -c credential.helper= -c credential.helper='!gh auth git-credential' \
  fetch --no-tags --depth=1 origin refs/heads/main

# Keep these exclusions aligned with paths-ignore in deploy-web.yml.
if ! git diff --no-renames --exit-code --name-only "${GITHUB_SHA:?Missing workflow revision}" FETCH_HEAD -- \
  . ':(exclude)README.md' ':(exclude)AGENTS.md' ':(exclude)docs/**'; then
  echo 'Website inputs changed. Deploy the latest revision of main.' >&2
  exit 1
fi
