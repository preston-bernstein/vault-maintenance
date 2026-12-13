#!/usr/bin/env bats
# Runs deploy/core/deploy.sh with ssh, scp and git stubbed. Checks the remote command lines.

setup() {
  STUBS="$BATS_TEST_TMPDIR/bin"
  LOG="$BATS_TEST_TMPDIR/ssh.log"
  mkdir -p "$STUBS"
  : >"$LOG"
  cat >"$STUBS/ssh" <<STUB
#!/usr/bin/env bash
printf '%s\n' "\$*" >>"$LOG"
case "\$*" in *mktemp*) echo "/tmp/vm-ABC123" ;; esac
if [ -p /dev/stdin ]; then cat >/dev/null; fi
STUB
  printf '#!/usr/bin/env bash\nexit 0\n' >"$STUBS/scp"
  cat >"$STUBS/git" <<'STUB'
#!/usr/bin/env bash
case "$*" in *rev-parse*) echo abc1234 ;; esac
exit 0
STUB
  chmod +x "$STUBS"/*
  export PATH="$STUBS:$PATH"
}

@test "deploy builds in the shipped dir, installs units and removes the dir" {
  run bash "$BATS_TEST_DIRNAME/../deploy/core/deploy.sh" </dev/null
  [ "$status" -eq 0 ]
  grep -q 'tar\\ -x\\ -C\\ /tmp/vm-ABC123' "$LOG"
  grep -q 'cd /tmp/vm-ABC123' "$LOG"
  grep -q 'docker build -f Dockerfile ' "$LOG"
  grep -q 'systemctl enable --now vault-maintenance.timer' "$LOG"
  grep -q 'rm\\ -rf\\ /tmp/vm-ABC123' "$LOG"
}
