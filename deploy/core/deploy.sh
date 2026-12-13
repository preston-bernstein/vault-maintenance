#!/usr/bin/env bash
# Retired: the job runs as a Kubernetes CronJob in home-infra now. Kept for history; do not run it.
# Builds the image on the core VM from committed source and installs the units.
# Usage: SSH_HOST=<host> ./deploy/core/deploy.sh
set -euo pipefail

SSH_HOST="${SSH_HOST:-core-agent}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
REMOTE_DIR=""
SHORT_SHA=""

log() {
  printf '%s\n' "$*" >&2
}

# Runs a command line built on this machine; callers quote values with printf %q.
run_remote() {
  ssh "$SSH_HOST" bash -c "$(printf "%q" "$1")"
}

cleanup() {
  if [[ -n "$REMOTE_DIR" ]]; then
    run_remote "$(printf 'rm -rf %q' "$REMOTE_DIR")" || log "warning: could not remove $REMOTE_DIR on $SSH_HOST"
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

# Ship only what is on origin/main: the build is tagged with the commit, so it must be a pushed one.
check_release() {
  git -C "$REPO_ROOT" fetch -q origin main
  if [[ "$(git -C "$REPO_ROOT" rev-parse HEAD)" != "$(git -C "$REPO_ROOT" rev-parse origin/main)" ]]; then
    log "HEAD is not origin/main; check out and pull main first"
    exit 1
  fi
  if [[ -n "$(git -C "$REPO_ROOT" status --porcelain)" ]]; then
    log "working tree is not clean; commit or discard changes first"
    exit 1
  fi
  SHORT_SHA="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"
}

ship_source() {
  log "shipping commit $(git -C "$REPO_ROOT" rev-parse --short HEAD) to $SSH_HOST:$REMOTE_DIR"
  git -C "$REPO_ROOT" archive HEAD | run_remote "$(printf 'tar -x -C %q' "$REMOTE_DIR")"
  scp -q \
    "$SCRIPT_DIR/vault-maintenance.service" \
    "$SCRIPT_DIR/vault-maintenance.timer" \
    "$SCRIPT_DIR/config.json" \
    "$SSH_HOST:$REMOTE_DIR/"
}

install_on_host() {
  run_remote "set -euo pipefail
    cd $(printf '%q' "$REMOTE_DIR")
    sudo docker build -f Dockerfile -t vault-maintenance:latest -t vault-maintenance:${SHORT_SHA} .
    sudo install -d -m 755 /etc/vault-maintenance
    sudo install -m 644 -o root -g root config.json /etc/vault-maintenance/config.json
    sudo install -m 644 -o root -g root vault-maintenance.service /etc/systemd/system/vault-maintenance.service
    sudo install -m 644 -o root -g root vault-maintenance.timer /etc/systemd/system/vault-maintenance.timer
    sudo systemctl daemon-reload
    sudo systemctl enable --now vault-maintenance.timer"
}

main() {
  check_release
  require_tools
  trap cleanup EXIT
  REMOTE_DIR="$(ssh "$SSH_HOST" 'mktemp -d /tmp/vm-XXXXXX')"
  ship_source
  install_on_host
  log "deployed to $SSH_HOST"
}

main "$@"
