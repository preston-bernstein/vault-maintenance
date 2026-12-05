#!/usr/bin/env bash
# Builds the image on the core VM from committed source and installs the units.
# Usage: SSH_HOST=<host> ./deploy/core/deploy.sh
set -euo pipefail

SSH_HOST="${SSH_HOST:-core-agent}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REMOTE_DIR=""

log() {
  printf '%s\n' "$*" >&2
}

cleanup() {
  if [[ -n "$REMOTE_DIR" ]]; then
    ssh "$SSH_HOST" "rm -rf '$REMOTE_DIR'" || log "warning: could not remove $REMOTE_DIR on $SSH_HOST"
  fi
}

require_tools() {
  local tool
  for tool in git ssh scp; do
    command -v "$tool" >/dev/null 2>&1 || {
      log "missing tool: $tool"
      exit 127
    }
  done
}

ship_source() {
  log "shipping commit $(git -C "$REPO_ROOT" rev-parse --short HEAD) to $SSH_HOST:$REMOTE_DIR"
  git -C "$REPO_ROOT" archive HEAD | ssh "$SSH_HOST" "tar -x -C '$REMOTE_DIR'"
  scp -q \
    "$SCRIPT_DIR/vault-maintenance.service" \
    "$SCRIPT_DIR/vault-maintenance.timer" \
    "$SCRIPT_DIR/config.json" \
    "$SSH_HOST:$REMOTE_DIR/"
}

install_on_host() {
  ssh "$SSH_HOST" "set -euo pipefail
    cd '$REMOTE_DIR'
    sudo docker build -f deploy/core/Dockerfile -t vault-maintenance:latest .
    sudo install -d -m 755 /etc/vault-maintenance
    sudo install -m 644 -o root -g root config.json /etc/vault-maintenance/config.json
    sudo install -m 644 -o root -g root vault-maintenance.service /etc/systemd/system/vault-maintenance.service
    sudo install -m 644 -o root -g root vault-maintenance.timer /etc/systemd/system/vault-maintenance.timer
    sudo systemctl daemon-reload
    sudo systemctl enable --now vault-maintenance.timer"
}

main() {
  require_tools
  trap cleanup EXIT
  REMOTE_DIR="$(ssh "$SSH_HOST" 'mktemp -d /tmp/vm-XXXXXX')"
  ship_source
  install_on_host
  log "deployed to $SSH_HOST"
}

main "$@"
