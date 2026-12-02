#!/usr/bin/env bash
# Print the newest stable upstream semver tag (vX.Y.Z), ignoring pre-releases.
# Run from the repository root after fetching upstream tags.
set -euo pipefail

tag="$(git tag -l 'v*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1 || true)"

if [ -z "$tag" ]; then
  echo "latest-stable-tag: no stable vX.Y.Z tag found" >&2
  exit 1
fi

printf '%s\n' "$tag"
