#!/usr/bin/env bash
# openGym deploy script for an Unraid host.
#
# Install at /boot/config/opengym-deploy.sh (persistent flash) and invoke it through a
# forced SSH command, e.g. in /boot/config/ssh/authorized_keys:
#
#   restrict,command="/bin/bash /boot/config/opengym-deploy.sh" ssh-ed25519 AAAA... opengym-gha
#
# It accepts only these commands from SSH_ORIGINAL_COMMAND:
#   status              current containers, images and disk
#   backup              stop api/web, tar data/, start them, verify the archive
#   staging <tag>       switch the staging stack and health-check it
#   deploy <tag>        record previous tag, back up, switch production, health-check, roll back on failure
#   rollback <tag>      switch production to a known tag and health-check
#
# It never prints .env values or tokens.

set -euo pipefail

PROD_DIR="/mnt/user/appdata/opengym"
STAGING_DIR="/mnt/user/appdata/opengym-staging"
BACKUP_DIR="/mnt/user/backups/opengym"
DEPLOY_LOG="${PROD_DIR}/deploy.log"
TAG_RE='^[A-Za-z0-9._-]+$'

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$DEPLOY_LOG"
}

die() {
  log "ERROR: $*"
  exit 1
}

compose() {
  local dir="$1"; shift
  local files=(-f "$dir/docker-compose.yml" -f "$dir/docker-compose.custom.yml")
  # Production alone gets the Tailscale sidecar that preserves the node and URL.
  if [ "$dir" = "$PROD_DIR" ] && [ -f "$dir/docker-compose.tailscale.yml" ]; then
    files+=(-f "$dir/docker-compose.tailscale.yml")
  fi
  docker compose \
    -p "$(basename "$dir")" \
    --project-directory "$dir" \
    --env-file "$dir/.env" \
    --env-file "$dir/.env.deploy" \
    "${files[@]}" \
    "$@"
}

web_port() {
  local dir="$1"
  [ -f "$dir/.env" ] || die "missing $dir/.env"
  grep -E '^WEB_PORT=' "$dir/.env" | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'"
}

wait_health() {
  local dir="$1" port attempt
  port="$(web_port "$dir")"
  [ -n "$port" ] || die "WEB_PORT is not set in $dir/.env"

  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 5 "http://127.0.0.1:${port}/api/health" >/dev/null 2>&1; then
      log "health: ok on 127.0.0.1:${port}"
      return 0
    fi
    sleep 2
  done

  log "health: FAILED on 127.0.0.1:${port} after 60s"
  return 1
}

write_tag() {
  local dir="$1" tag="$2" tmp
  mkdir -p "$dir"
  tmp="$(mktemp)"
  if [ -f "$dir/.env.deploy" ]; then
    grep -v '^OPENGYM_TAG=' "$dir/.env.deploy" > "$tmp" || true
  fi
  printf 'OPENGYM_TAG=%s\n' "$tag" >> "$tmp"
  install -m 600 "$tmp" "$dir/.env.deploy"
  rm -f "$tmp"
}

current_tag() {
  local dir="$1"
  [ -f "$dir/.env.deploy" ] || return 0
  grep -E '^OPENGYM_TAG=' "$dir/.env.deploy" | tail -n 1 | cut -d= -f2- || true
}

do_status() {
  log "status:"
  compose "$PROD_DIR" ps 2>&1 || true
  echo "--- containers ---"
  docker ps --filter "name=opengym" --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}' 2>&1 || true
  echo "--- disk ---"
  df -h /mnt/user 2>&1 | tail -n 2 || true
}

do_backup() {
  local ts archive
  ts="$(date +%Y%m%d-%H%M%S)"
  archive="${BACKUP_DIR}/data-${ts}.tar.gz"
  mkdir -p "$BACKUP_DIR"

  log "backup: stopping api and web"
  compose "$PROD_DIR" stop api web || true

  log "backup: archiving ${PROD_DIR}/data"
  if ! tar czf "$archive" -C "$PROD_DIR" data; then
    log "backup: archive failed; restarting services"
    compose "$PROD_DIR" up -d --no-build || true
    die "backup failed"
  fi

  compose "$PROD_DIR" up -d --no-build || true

  tar tzf "$archive" >/dev/null || die "backup archive verification failed: $archive"
  log "backup: wrote $archive"

  # Keep the 10 newest archives. The one just written is always newest, so it survives.
  ls -1t "$BACKUP_DIR"/data-*.tar.gz 2>/dev/null | tail -n +11 | while read -r old; do
    [ "$old" = "$archive" ] && continue
    rm -f "$old" && log "backup: pruned $old"
  done
}

do_staging() {
  local tag="$1"
  log "staging: switching to $tag"
  write_tag "$STAGING_DIR" "$tag"
  compose "$STAGING_DIR" pull
  compose "$STAGING_DIR" up -d --no-build

  if wait_health "$STAGING_DIR"; then
    log "staging: $tag is healthy"
    return 0
  fi

  log "staging: $tag unhealthy; logs follow"
  compose "$STAGING_DIR" logs --tail=80 api web 2>&1 | tail -n 80 || true
  die "staging failed"
}

do_deploy() {
  local tag="$1" previous
  previous="$(current_tag "$PROD_DIR")"
  log "deploy: current=${previous:-<none>} target=${tag}"

  do_backup
  write_tag "$PROD_DIR" "$tag"

  log "deploy: pulling images"
  compose "$PROD_DIR" pull
  compose "$PROD_DIR" up -d --no-build

  if wait_health "$PROD_DIR"; then
    log "deploy: ${tag} is live"
    return 0
  fi

  log "deploy: ${tag} unhealthy; collecting logs"
  compose "$PROD_DIR" logs --tail=80 api web 2>&1 | tail -n 80 || true

  if [ -n "$previous" ]; then
    log "deploy: rolling back to ${previous}"
    write_tag "$PROD_DIR" "$previous"
    compose "$PROD_DIR" pull || true
    compose "$PROD_DIR" up -d --no-build || true
    wait_health "$PROD_DIR" || log "deploy: rollback health check also failed"
  else
    log "deploy: no previous tag recorded; leaving the failed stack in place"
  fi

  die "deploy failed for ${tag}"
}

do_rollback() {
  local tag="$1"
  log "rollback: switching production to ${tag}"
  write_tag "$PROD_DIR" "$tag"
  compose "$PROD_DIR" pull
  compose "$PROD_DIR" up -d --no-build

  wait_health "$PROD_DIR" || die "rollback to ${tag} failed"
  log "rollback: ${tag} is live"
}

main() {
  local command="${SSH_ORIGINAL_COMMAND:-}"
  [ -n "$command" ] || die "no command supplied"

  # Split on whitespace; reject newlines and extra arguments.
  read -r -a args <<< "$command"
  local verb="${args[0]:-}"

  case "$verb" in
    status|backup)
      [ "${#args[@]}" -eq 1 ] || die "unexpected arguments for ${verb}"
      "do_${verb}"
      ;;
    staging|deploy|rollback)
      [ "${#args[@]}" -eq 2 ] || die "${verb} needs exactly one tag"
      [[ "${args[1]}" =~ $TAG_RE ]] || die "invalid tag: ${args[1]}"
      "do_${verb}" "${args[1]}"
      ;;
    *)
      die "refused: ${verb}"
      ;;
  esac
}

main "$@"
