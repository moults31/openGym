# AGENTS.md — working rules for this fork

This repository is **moults31/openGym**, a deployment-focused fork of
[DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym) (AGPL-3.0-or-later).

## The one rule that matters

**Upstream is the source of truth.** This fork exists to build and deploy openGym to a
private Unraid host, not to re-implement it. Custom commits are **deployment-only** and
live in:

- `deploy/` — Unraid compose overrides and the deploy script
- `.github/workflows/` — CI, sync, drift, release and rollback automation
- `docs/` — custom-change log, sync log, inventory
- `AGENTS.md`, `.opencode/` — agent instructions

Do **not** change application code (`api/`, `frontend/`, `web/`, `mcp/`, `catalogue/`,
`scripts/`) on `custom` unless the change is unavoidable for deployment. If it is, put it
on a `feature/*` branch, document it in `docs/CUSTOM.md`, and keep the diff small enough
to upstream later.

## Branches

| Branch | Meaning |
| --- | --- |
| `main` | Mirror of the latest stable upstream tag. No custom commits. Disposable; the sync workflow force-updates it. |
| `custom` | Default branch and deploy branch: `main` + deployment-only commits. |
| `feature/*` | Anything that touches app code or experiments. Merge to `custom` through a PR. |

Never commit directly to `main`. Never put custom commits on `main`.

## Sync rules

- `sync-upstream.yml` runs daily (06:17 UTC). It mirrors the latest stable `vX.Y.Z` tag to
  `main`, merges it into `custom` through a PR, and auto-merges when clean and green.
- A conflicting sync PR is labelled `sync-conflict` and blocks release via the `drift`
  gate. Resolve it on the sync branch; do not bypass the gate.
- The `drift` check must be green before any release: the latest stable upstream tag must
  be an ancestor of `custom`.

## Secrets and data — never commit

- Never commit `.env`, `.env.deploy`, SSH keys, Tailscale auth keys/OAuth secrets, GitHub
  tokens, or anything under `data/`.
- `data/` holds passkeys, the session secret, `org.json`, `share/` and uploads. It is
  git-ignored and must stay out of the repository.
- Never print secret values. When inspecting `.env`, redact values:
  `sed -E 's/=.*/=.../' .env`.
- Health and workout data are private. Do not put them in issues, PRs, logs or commits.

## What not to document (privacy)

This is a public repository. Never commit operator-specific infrastructure details:

- Hostnames, Tailscale/MagicDNS names, machine names, or container names tied to the
  operator.
- IP addresses (public or private), ports, domains, tunnel IDs, or Access application
  names.
- File paths that identify the operator's machine, backup locations, or disk layout.
- User counts, account names, or anything derived from health/workout data.
- Credentials, keys, tokens, `.env` values, or session secrets.

Use placeholders (`<unraid-host>`, `<tailnet-origin>`, `<public-host>`, `<web-port>`) and
keep the real values in the private operator note (`99-Private/` in the vault) or in
repository variables/secrets. When an example needs an address, use the RFC 5737
documentation ranges (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`) and
`example.com`.

`scripts/custom/check-no-infra.sh` enforces this in CI. Run it before pushing. The
`reviewer` agent treats a violation as blocking.

## Before you push

Run the same checks CI runs:

```bash
# API
(cd api && npm ci --omit=optional --no-audit --no-fund && npm test)

# Frontend
(cd frontend && npm ci --ignore-scripts --no-audit --no-fund && npm test && npm run build)
```

If you only changed docs/workflows, say so in the PR and let `ci` confirm.

## Build and deploy

Images are built by `.github/workflows/release-deploy.yml` and pushed to
`ghcr.io/moults31/opengym-{api,web,mcp}`. Deploys go to the Unraid host (its address and
port are in the private operator note, not this repo) through a forced-command
SSH key and the deploy script in `deploy/unraid/`.

- Custom image tag: `v<upstream>-custom.<run_number>` (e.g. `v1.4.5-custom.1`).
- Web build arg: `APP_BUILD=custom.<short-sha>` so the About screen identifies the build.
- The emergency brake is the repository variable `DEPLOY_PAUSED`. Deploys run only when it
  is exactly `false`.
- Do **not** change `ORIGIN`, `RP_ID`, the public hostname, or its tunnel/serve
  configuration. Passkeys and existing sessions depend on them.
- `SOCIAL=on` is the fork's trusted-instance family mode (docs/SOCIAL.md). It is app code and
  lives on `feature/social-*`, never as a deployment-only commit on `custom`.

See `docs/CUSTOM.md`, `docs/UPSTREAM.md`, `docs/INVENTORY.md` and `deploy/unraid/README.md`.

## Licence

AGPL-3.0-or-later. This fork is **private** while it holds operator-specific deployment
notes; a sanitized public mirror can be published later. Keep upstream copyright and
licence notices intact; if the fork (or a modified version) is served over a network, the
modified source must remain available under the AGPL. The `reviewer` agent checks this.
