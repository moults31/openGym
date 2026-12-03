---
name: upstream-sync
description: Sync moults31/openGym with the latest stable DuarteSantos8/openGym tag, resolve sync-conflict PRs, and verify the drift gate. Use for daily sync checks or when a sync PR is red.
---

# Upstream sync

## What "synced" means

The newest stable upstream tag (`vX.Y.Z`, no pre-release) is an **ancestor of `custom`**.
That is exactly what `.github/workflows/drift.yml` checks.

## Inspect

```bash
gh pr list --label sync-conflict --state open
gh run list --workflow drift.yml --branch custom --limit 3
git fetch upstream --tags
scripts/custom/latest-stable-tag.sh
```

## Resolve a sync-conflict PR

```bash
gh pr list --label sync-conflict --state open --json number,headRefName
git fetch origin
git switch <headRefName>
git merge refs/tags/<latest-tag>
# resolve conflicts
```

Rules:

- `main` stays clean; custom changes live in `deploy/`, `.github/workflows/`, `docs/`.
- If a conflict is in app code, read `docs/CUSTOM.md` before choosing.
- Prefer upstream behaviour. Keep any custom change minimal and record it.

Then push the branch and let `ci` and `drift` verify it. Do not run the full API or
frontend suites on the Unraid host; see `AGENTS.md`, "Tests and builds run in CI, not on
the host". A quick check is one affected file:

```bash
(cd api && node --test test/<file>.test.js)
(cd frontend && npx vitest run <path/to/file.test.jsx>)
```

`gh pr checks <number> --watch`

Auto-merge finishes the PR when `ci` and `drift` pass. Do not bypass the gate.

## Manual sync (workflow dispatch)

```bash
gh workflow run sync-upstream.yml
gh run watch
```

`SYNC_TOKEN` must exist; a PR opened with `GITHUB_TOKEN` does not trigger `ci`/`drift`.
