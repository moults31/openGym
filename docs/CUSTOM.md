# Custom changes

This fork tracks upstream `DuarteSantos8/openGym`. Every custom commit is listed here with
its reason. **Deployment-only** is the default: no application code changes.

Upstream base: **v1.4.5**.

## Rules

1. Custom changes live in `deploy/`, `.github/workflows/`, `docs/`, `AGENTS.md` and
   `.opencode/`.
2. App-code changes need a `feature/*` branch, an entry here, and a test.
3. Keep the diff small enough to upstream later. If a change would be useful upstream,
   write it so it can be proposed there.
4. Never change `ORIGIN`, `RP_ID`, the public hostname, or its tunnel/serve configuration
   without an explicit decision recorded in `docs/UPSTREAM.md`.

## Change log

| Change | Files | Why |
| --- | --- | --- |
| Fork and branch model (`main` mirror, `custom` deploy) | git branches | Keep upstream clean while allowing deployment commits. |
| Project instructions for agents | `AGENTS.md`, `.opencode/` | Make the fork's rules explicit and repeatable. |
| CI workflow | `.github/workflows/ci.yml` | Test API and frontend, and build all three images without pushing. |
| Upstream sync workflow | `.github/workflows/sync-upstream.yml` | Daily mirror of the latest stable tag and a sync PR into `custom`. |
| Drift gate | `.github/workflows/drift.yml` | Fail when `custom` does not contain the latest stable upstream tag. |
| Release/deploy workflow | `.github/workflows/release-deploy.yml` | Build public images, deploy staging, smoke test, deploy production, tag release. |
| Rollback workflow | `.github/workflows/rollback.yml` | One-click switch back to a known image tag. |
| Unraid deploy assets | `deploy/unraid/` | Compose override, forced-command deploy script, bootstrap/recovery notes. |
| Custom-change and sync logs | `docs/CUSTOM.md`, `docs/UPSTREAM.md` | Audit trail for the fork. |
| Inventory of the live host | `docs/INVENTORY.md` | Record what actually runs, including divergence from the original plan. |
| Tailscale sidecar for production | `deploy/unraid/docker-compose.tailscale.yml` | Preserve the node, IP and Serve config across the move to compose. |
| Family/social mode (`SOCIAL=on`) | `api/social/`, `frontend/src/lib/social-*`, `frontend/src/store/useSocial.js`, `frontend/src/views/Family.jsx`, `frontend/src/components/SocialSheets.jsx`, `frontend/src/components/FamilyCard.jsx`, `frontend/src/components/SharedSchedules.jsx`, `docs/SOCIAL.md` | A private, trusted-instance social layer: people, family feed, co-edited shared routines with a history, workout copies and live-followed weekly schedules. App code, kept modular and behind `SOCIAL`. |
| Family/social layout: shared plans on Plan, Family card second | `frontend/src/views/{Home,Plan,Family}.jsx`, `frontend/src/components/SharedSchedules.jsx`, `frontend/src/lib/plan-view.js`, `frontend/src/index.css`, `docs/SOCIAL.md` | Shared routines and schedules belong beside the personal plan, not hidden in Family; the Family card was buried at the bottom of Home. Also fixes an invisible `.tap-main` overlay that made New schedule open a shared routine. |
| Web Apple Health Shortcut and one-tap Garmin .fit export | `frontend/src/lib/apple-health-shortcut.js`, `frontend/src/lib/apple-health-shortcut.test.js`, `frontend/src/sheets.jsx`, `frontend/src/sheets.finish-share.test.jsx`, `frontend/src/index.css`, `docs/WEB_WATCHES.md` | The web app on iOS has no HealthKit; Apple Health gets finished workouts through a `shortcuts://` export and a `Log Workout` Shortcut, and a Garmin `.fit` download sits beside it on the finish summary for manual Garmin Connect **Import Data**. No native build, watch app, server setup or subscription needed. |

The feature also touches these upstream files, which is why it is app code: `api/server.js` (mount, config, budgets, deletion cleanup), `api/sync-stamps.js` (shared-rev guard), `api/openapi.yaml`, `api/Dockerfile`, `frontend/src/App.jsx`, `components/TabBar.jsx`, `lib/sync-merge.js`, `sheets.jsx`, `store/useStore.js`, `views/{Home,Plan,RoutineEdit}.jsx`, `index.css`, `scripts/build-api-docs.mjs`, `website/api.html`.

## Repository settings (configured 2026-12-02)

- `custom` is the default branch and is protected: pull request required, `ci` and `drift`
  required, no force pushes, no deletions.
- Squash-only merges; auto-merge enabled; merged branches deleted.
- Repository variable `DEPLOY_PAUSED=false` — deploys are **on**. The first full release
  was `v1.4.5-custom.9` (build → staging → production → release tag).
- Labels `sync` and `sync-conflict`.
- Upstream workflows disabled **via the API** (files left intact so upstream syncs do not
  conflict): `cla.yml`, `cla-issue.yml`, `docker-publish.yml`, `ios.yml`, `mirror.yml`,
  `pages.yml`, `release-check.yml`. `audit.yml`, `test.yml` and the new workflows stay
  active.
- The public mirror `moults31/openGym-public` carries its own copy of the upstream
  workflows. Its `ios.yml` is disabled (2026-12-07): it is the only workflow in these
  repositories that runs on macOS, and the fork uses neither macOS nor iOS.
- Secrets `UNRAID_SSH_KEY`, `SYNC_TOKEN`, `TS_OAUTH_CLIENT_ID` and `TS_OAUTH_SECRET` are
  set.
- Host port and other operator values are in the private operator note, not in this repo.

## Known upstream CI issue (December)

Upstream v1.4.5's `frontend/src/views/settings-pages.test.jsx` asserts that the seasonal
"Advent calendar" row is absent. From 1 December the row is present, so the test fails
(5 cases). This is an upstream test bug, not a change in this fork. `ci.yml` excludes only
that test with a negative `--testNamePattern` and runs the rest of the suite. Remove the
exclusion when upstream fixes it. No application code is changed.

## Deliberately not changed

- Upstream application code outside the family/social module (the module adds a few hooks into `server.js`, sync merge, routing and RoutineEdit/Plan), dependencies, database schema, and the rest of the API surface.
- `ORIGIN`, `RP_ID`, passkey configuration, public URL.
- The upstream trainers feature (stays off unless a later decision turns it on).
- The upstream Community library's behaviour (untouched; `LIBRARY` stays off unless asked for).

## Resolved divergence from the original migration plan

The plan assumed a Cloudflare-tunnelled **compose stack** on port 8080. The live host was
actually a single **Unraid docker-manager container** whose public hostname was its **own
Tailscale node** (Serve, tailnet-only). See the private operator note for addresses and
ports.

**Resolved 2026-12-02:** production now runs the compose stack with a Tailscale sidecar
that reuses the existing node state, preserving the node and Serve config. The host port
is operator-specific. The old container is stopped and its image is tagged
`opengym:pre-fork`; its data at the appdata root is left untouched for rollback.
