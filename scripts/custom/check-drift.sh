#!/usr/bin/env bash
# Fail unless the newest stable upstream tag is an ancestor of the given ref.
# Usage: scripts/custom/check-drift.sh [ref]   (default: HEAD)
set -euo pipefail

ref="${1:-HEAD}"
tag="$(scripts/custom/latest-stable-tag.sh)"

if git merge-base --is-ancestor "$tag" "$ref"; then
  echo "drift: ok — latest upstream ${tag} is an ancestor of ${ref}"
  exit 0
fi

echo "drift: FAIL — latest upstream ${tag} is NOT in ${ref}" >&2
echo "Run the sync workflow (or resolve its sync-conflict PR) before releasing." >&2
exit 1
