---
name: opengym-arch
description: Explains the openGym fork architecture — branches, images, sync, drift, release and the private Unraid host — and the invariants that must not change.
---

# openGym fork architecture

```
DuarteSantos8/openGym (upstream tags)
        │ daily fetch, newest stable vX.Y.Z
        ▼
moults31/openGym
  main    mirror of the tag, no custom commits, disposable
  custom  main + deployment-only commits (default, deploy branch)
        │ ci + drift
        ▼
GitHub Actions release-deploy.yml
  build ghcr.io/moults31/opengym-{api,web,mcp}:v<ver>-custom.<n>
  deploy staging → smoke → deploy production → tag release
        │ Tailscale CI node + restricted SSH key
        ▼
<unraid-host>:<appdata>/opengym
  docker-compose.yml + docker-compose.custom.yml
  + docker-compose.tailscale.yml + .env + data/
        │
        ▼
<tailnet-origin>  (Tailscale Serve, tailnet-only)
        │ optional: <public-host> (Cloudflare Tunnel + Access)
        ▼
users
```

## Invariants

- `ORIGIN` and `RP_ID` stay as configured. Passkeys depend on them.
- The production sidecar reuses the existing Tailscale node state, preserving the origin
  and its Serve config. Do not start it alongside the old container.
- `data/` is the only state: passkeys, session secret, `org.json`, `share/`, uploads.
  Back it up before changes; never commit it.
- Images are public on GHCR; the host pulls without a registry login.
- `main` never carries custom commits.
- The drift gate is not bypassed.
- Host addresses, ports and the public entry live in a private note, not this repository.

## Branch and release identity

- Custom tag: `v<upstream>-custom.<run_number>`.
- Web build arg `APP_BUILD=custom.<short-sha>` identifies the build in the About screen.
- Immutable image tags only for deploy; `custom` is a convenience tag.

## Where things live

| Concern | Path |
| --- | --- |
| Rules | `AGENTS.md` |
| Custom-change log | `docs/CUSTOM.md` |
| Sync log and conflict policy | `docs/UPSTREAM.md` |
| Deployment assumptions | `docs/DEPLOYMENT.md` |
| Deploy assets | `deploy/unraid/` |
| Workflows | `.github/workflows/` |
| Sync helpers | `scripts/custom/` |
