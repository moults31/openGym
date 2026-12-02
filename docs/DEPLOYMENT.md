# Deployment

This fork deploys to a private Unraid host. The real host names, addresses, ports and
paths are operator-specific and live in a private note, **not in this repository**. The
repository contains only the mechanism, so it can be published without exposing the
operator's network.

## Assumptions

- An Unraid host reachable over Tailscale, with root SSH enabled.
- A tailnet-only HTTPS origin served by the production Tailscale sidecar.
- Optionally, a Cloudflare Tunnel + Access application in front of that origin.
- Images: `ghcr.io/<owner>/opengym-{api,web,mcp}:<tag>` (public GHCR).
- Stack: upstream `docker-compose.yml` + `docker-compose.custom.yml` (image overrides)
  + `docker-compose.tailscale.yml` (production sidecar only).
- Live data: `<appdata>/opengym/data`; backups: `<backups>/opengym`.

## Repository settings

Variables (Settings → Secrets and variables → Actions → Variables):

| Variable | Meaning |
| --- | --- |
| `UNRAID_HOST` | SSH/MagicDNS name of the Unraid host on the tailnet. |
| `STAGING_WEB_PORT` | Published staging port (default 8081). |
| `DEPLOY_PAUSED` | Must be exactly `false` for a release to run. |

Secrets: `SYNC_TOKEN`, `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`, `UNRAID_SSH_KEY`.

The operator keeps the real values outside this repository.

## Invariants

- `ORIGIN` and `RP_ID` stay as configured; passkeys depend on them.
- The production Tailscale sidecar reuses the existing node state, preserving the origin
  and its Serve config.
- Back up the data directory before any production change.
- Never commit `.env`, `.env.deploy`, keys, tokens or health data.

See `deploy/unraid/README.md` for the mechanism, `docs/CUSTOM.md` for the fork's changes,
and `docs/UPSTREAM.md` for the sync policy.
