# Upstream sync log

Upstream: [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym)
Policy: `main` mirrors the latest stable tag; `custom` = `main` + deployment-only commits.

## How a sync works

1. `sync-upstream.yml` fetches upstream tags and picks the newest stable `vX.Y.Z`
   (pre-releases ignored).
2. It force-updates `main` to that tag.
3. It merges the tag into `sync/upstream-<tag>` (based on `custom`) and opens a PR to
   `custom`.
4. Clean merge → auto-merge when `ci` and `drift` are green.
5. Conflict → the PR is labelled `sync-conflict`, an issue is opened, and the `drift` gate
   keeps releases blocked until an agent resolves it.

`SYNC_TOKEN` (fine-grained PAT) creates the PR and enables auto-merge, because a PR opened
with the default `GITHUB_TOKEN` does not trigger downstream workflows.

## Conflict routine (agents)

```bash
gh pr list --label sync-conflict --state open
git fetch origin
git switch <sync-branch>
git merge refs/tags/<tag>
# resolve; keep main clean; custom changes belong in deploy/, .github/, docs/
# run the test commands in AGENTS.md
git push
```

If the conflict is genuinely ambiguous, leave the PR open with a note and do **not**
bypass the drift gate.

## Log

| Date | Upstream tag | Result | Notes |
| --- | --- | --- | --- |
| 2026-12-02 | v1.4.5 | Baseline | Fork created; `custom` branched from `v1.4.5`. No sync conflicts yet. |
| 2026-12-02 | v1.4.6 | Merged (#2), ancestry restored (#3) | Squash-only merge put the v1.4.6 tree on `custom` without the tag as an ancestor; #3 adds the merge commit the drift gate reads. No tree change beyond this log. |
| 2026-12-24 | v1.4.7 | Merged (#7), ancestry restored | Resolved conflicts in `frontend/src/sheets.jsx`, `frontend/src/views/{Plan,RoutineEdit}.jsx`, `api/test/sync-stamps.test.js` and regenerated `website/api.html`; social imports follow upstream's `.ts` modules. The squash-only merge of #7 put the tag's tree on `custom` without the tag as an ancestor; a merge commit of `v1.4.7` (`-s ours`) restores the ancestry `drift` reads. |

## Decisions

- **2026-12-02** — Fork is private (it was public briefly, then made private to avoid
  publishing operator infrastructure details); images are public on GHCR. `custom` is the
  default branch; `main` stays a disposable mirror.
- **2026-12-02** — Deploy target is the Unraid host over Tailscale with a restricted SSH
  key and a forced-command deploy script. No inbound ports, no long-lived runner.
- **2026-12-02** — Social features are now the fork's `SOCIAL` family mode (docs/SOCIAL.md);
  TestFlight and upstreaming remain later decisions.
- **2026-12-02** — Host addresses, ports and the public entry live in a private operator
  note, not in this repository. The fork was made private for that reason.

## Status

- Sync is active. The first run (2026-12-02) found `custom` already current at `v1.4.5`,
  mirrored `main` to the tag, and opened no PR.
- `drift` is green on `custom`.
- `DEPLOY_PAUSED=false`: the first full release/deploy (`v1.4.5-custom.9`) built and
  pushed images, deployed staging, deployed production, and tagged the release.
- Production runs the compose stack (`api`/`web`/`mcp`) plus a Tailscale sidecar that
  reuses the existing node state, preserving the node and URL. The host port is
  operator-specific.

## Open questions

- Production topology: keep the Unraid single-container (embedded Tailscale) or move to
  the upstream compose stack? The public hostname is currently the container's Tailscale
  node, so a compose migration must preserve it. See `docs/INVENTORY.md`.
