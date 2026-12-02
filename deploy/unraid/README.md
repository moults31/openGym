# Unraid deployment assets

Everything here is **deployment-only**. It never changes application code.

> Host addresses, ports and the public entry are operator-specific and live in a private
> note, **not in this repository**. The examples below use placeholders.

## Files

| File | Purpose |
| --- | --- |
| `docker-compose.custom.yml` | Image-only override; tags come from `OPENGYM_TAG`. |
| `docker-compose.tailscale.yml` | Production-only Tailscale sidecar that reuses the existing node state. |
| `opengym-deploy.sh` | Forced-command deploy script: `status`, `backup`, `staging <tag>`, `deploy <tag>`, `rollback <tag>`. |
| `README.md` | This file. |

## Layout on the host

```
<appdata>/opengym/                         production stack
  docker-compose.yml                       upstream compose (from the repo)
  docker-compose.custom.yml                image overrides
  docker-compose.tailscale.yml             production-only Tailscale sidecar
  .env                                     runtime config (never committed)
  .env.deploy                              written by the deploy script (OPENGYM_TAG)
  data/                                    passkeys, session secret, org.json, share/, uploads/
  deploy.log
<appdata>/opengym-staging/                 staging stack (same files, staging WEB_PORT)
<backups>/opengym/                         data-<timestamp>.tar.gz (10 newest kept)
/boot/config/opengym-deploy.sh             persistent copy of the deploy script
```

`WEB_PORT` in `.env` is the published host port. Choose a free one; the deploy script
health-checks `http://127.0.0.1:${WEB_PORT}/api/health`.

## One-time bootstrap

1. **Back up production** (see "Backup and restore").
2. **Create the deploy key** on a trusted machine:
   ```bash
   ssh-keygen -t ed25519 -N '' -C opengym-gha -f opengym-gha
   ```
   Store the private key as the GitHub secret `UNRAID_SSH_KEY`. Never commit it.
3. **Install the script and key persistently.** `/root` and `/usr/local` are RAM disks on
   Unraid, so use the flash:
   ```bash
   install -m 755 deploy/unraid/opengym-deploy.sh /boot/config/opengym-deploy.sh
   mkdir -p /boot/config/ssh
   printf 'restrict,command="/bin/bash /boot/config/opengym-deploy.sh" %s\n' \
     "$(cat opengym-gha.pub)" >> /boot/config/ssh/root/authorized_keys
   chmod 600 /boot/config/ssh/root/authorized_keys
   ```
   On hosts where `/root/.ssh` is already a symlink to `/boot/config/ssh/root`, that file
   is persistent without a `go` change. Otherwise add a boot step to copy it into
   `/root/.ssh/authorized_keys`. **Verify after a reboot.**
4. **Tailscale for CI.** Create tag `tag:ci`, an OAuth client with `auth_keys` write and
   that tag, and an ACL rule allowing `tag:ci` to reach `<unraid-host>:22`. Store the
   credentials as `TS_OAUTH_CLIENT_ID` / `TS_OAUTH_SECRET`.
5. **GHCR.** Images are public, so the host pulls without a registry login.
6. **Verify the forced command:**
   ```bash
   ssh -i opengym-gha root@<unraid-host> status      # prints status
   ssh -i opengym-gha root@<unraid-host> 'id'        # must be refused
   ```

## Staging

`<appdata>/opengym-staging` is a copy of the production stack with a different `WEB_PORT`
and a **copy** of `data/`. It is not connected to the public hostname. Passkeys will not
work there (different origin); use password login.

```bash
opengym-deploy.sh staging v1.4.5-custom.1
curl -fsS http://127.0.0.1:<staging-port>/api/health
```

## Production cutover

1. Cold backup: stop the old container, tar the appdata dir and the Unraid template,
   restart it.
2. Copy the data into `data/` (keep the old container's originals at the appdata root for
   rollback), generate `.env`, install the three compose files.
3. Stop the old container.
4. Start the stack:
   ```bash
   docker compose -p opengym --project-directory <appdata>/opengym \
     --env-file .env --env-file .env.deploy \
     -f docker-compose.yml -f docker-compose.custom.yml \
     -f docker-compose.tailscale.yml up -d --no-build
   ```
5. Health-check `http://127.0.0.1:${WEB_PORT}/api/health`; on failure, `down` and restart
   the old container.

The sidecar reuses the existing node state (default `<appdata>/opengym/.tailscale_state`,
override with `OPENGYM_STATE_DIR`), so the node, its address and the Serve config survive.

Verify: public health, config, password route, MCP, and the build label. Roll back with
the steps below and keep the pre-cutover archive.

## Rollback

```bash
cd <appdata>/opengym
docker compose -p opengym --project-directory . --env-file .env --env-file .env.deploy \
  -f docker-compose.yml -f docker-compose.custom.yml -f docker-compose.tailscale.yml down
docker start <old-container>
```

The old image is tagged `opengym:pre-fork`; the full pre-cutover archive is in
`<backups>/opengym/`.

## Backup and restore

```bash
# backup (the deploy script also does this)
opengym-deploy.sh backup

# restore (production stopped)
cd <appdata>/opengym
docker compose stop api web
tar xzf <backups>/opengym/data-<timestamp>.tar.gz -C <appdata>/opengym
docker compose up -d --no-build
```

Copy backups off the array. Never commit them.

## Emergency brake

Set the repository variable `DEPLOY_PAUSED` to anything other than `false` to skip
`release-deploy.yml`. Rollback remains available.
