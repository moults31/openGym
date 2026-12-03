---
name: unraid-deploy
description: Deploy moults31/openGym images to a private Unraid host through the restricted SSH deploy script, run staging and production deploys, roll back, and diagnose failures.
---

# Unraid deploy

Host addresses, ports and the public entry are operator-specific and live in a private
note, **not in this repository**. Examples use placeholders.

## Deploy script

Installed at `/boot/config/opengym-deploy.sh`, invoked by a forced SSH command:

```bash
ssh -i <key> root@<unraid-host> status
ssh -i <key> root@<unraid-host> "staging v1.4.5-custom.1"
ssh -i <key> root@<unraid-host> "deploy v1.4.5-custom.1"
ssh -i <key> root@<unraid-host> "rollback v1.4.5-custom.0"
ssh -i <key> root@<unraid-host> backup
```

Anything else is refused. Tags must match `^[A-Za-z0-9._-]+$`.

## Normal release

```bash
gh workflow run release-deploy.yml -R moults31/openGym
gh run watch -R moults31/openGym
```

It re-checks drift, builds `ghcr.io/moults31/opengym-{api,web,mcp}:v<upstream>-custom.<n>`,
deploys staging, smoke tests, deploys production, then tags the release.

`DEPLOY_PAUSED` must be `false`. It is the emergency brake.

The workflow reaches the host through `vars.UNRAID_HOST`; set it in the repository
variables, not in code.

## Diagnose a failure

```bash
gh run view <run-id> --log-failed -R moults31/openGym
ssh -i <key> root@<unraid-host> status
ssh -i <key> root@<unraid-host> 'tail -n 80 <appdata>/opengym/deploy.log'
```

The deploy script health-checks `127.0.0.1:${WEB_PORT}` and rolls production back to the
previous tag when it fails. If the rollback also fails, use `rollback <known-good-tag>`,
then restore `data/` from `<backups>/opengym/` if needed.

## Backups

Before any production change: `opengym-deploy.sh backup`, then copy the archive off the
array. Keep the 10 newest; never commit one.

## Do not

- Print `.env` values.
- Delete `data/`.
- Run arbitrary commands through the deploy key.
- Run test suites, app builds or Docker builds on the host; full verification is `ci`'s job
  (see `AGENTS.md`).
- Health-check through the public URL; use `127.0.0.1:${WEB_PORT}`.
- Put host addresses, ports or the public entry in this repository.
