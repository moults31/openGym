#!/usr/bin/env bash
# Fail if operator-specific infrastructure details appear in fork-owned files.
#
# This repository is public. Real host names, addresses, ports, domains and paths belong
# in a private operator note (or in repository variables/secrets), never in the tree.
# Use placeholders such as <unraid-host>, <tailnet-origin>, <public-host>, <web-port>.
#
# Run before pushing; CI runs it as the "privacy guard" job.
set -euo pipefail

paths=()
for p in \
  AGENTS.md \
  docs/CUSTOM.md \
  docs/UPSTREAM.md \
  docs/DEPLOYMENT.md \
  deploy \
  .opencode \
  .github/workflows \
  scripts/custom
do
  [ -e "$p" ] && paths+=("$p")
done

if [ "${#paths[@]}" -eq 0 ]; then
  echo "privacy: nothing to scan"
  exit 0
fi

patterns=(
  # Tailscale CGNAT 100.64.0.0/10
  '\b100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}\b'
  # RFC 1918
  '\b10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\b'
  '\b192\.168\.[0-9]{1,3}\.[0-9]{1,3}\b'
  '\b172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}\.[0-9]{1,3}\b'
  # Tailnet / operator domains
  '\.ts\.net\b'
  '\bsnapper-lionfish\b'
  '\bchup\.ca\b'
  '\bcloudflareaccess\.com\b'
  # Operator host, service names, ports, user counts
  '\bpizza\b'
  '\bqbittorrent\b'
  '\bopengym\.chup\.ca\b'
  '\b8310\b'
  '\b4 users\b'
)

hits=0
for pat in "${patterns[@]}"; do
  while IFS= read -r line; do
    printf 'privacy: %s\n' "$line"
    hits=$((hits + 1))
  done < <(grep -RInE --exclude-dir=.git --exclude=check-no-infra.sh -- "$pat" "${paths[@]}" 2>/dev/null || true)
done

if [ "$hits" -gt 0 ]; then
  printf 'privacy: %d operator-specific detail(s) found.\n' "$hits" >&2
  printf 'privacy: use placeholders and keep real values in the private operator note.\n' >&2
  exit 1
fi

echo "privacy: clean"
