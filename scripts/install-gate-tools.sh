#!/usr/bin/env bash
# Install the pinned gate tools into one folder outside the repo, then print the PATH line to use.
#   bash scripts/install-gate-tools.sh [DIR]      (default: $HOME/.cache/vault-gate-tools)

# Python tools install from hash-locked ci-tools/requirements.txt. jscpd and commitlint install from ci-tools/package-lock.json (npm ci).
# The two binaries (actionlint, vale) must match the SHA-256 below, or the install stops. Linux x86_64 only.
# To bump a binary, change the version and the hash together, from the release's own checksums file.
set -euo pipefail

ACTIONLINT_VERSION=1.7.12
ACTIONLINT_SHA256=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
VALE_VERSION=3.27.0
VALE_SHA256=c80d62f6bce87b81843ac5b512a26e63213927b957adba0a64fc594570da2000
SHELLCHECK_VERSION=0.12.0
SHELLCHECK_SHA256=28827970d4166f58329182a0593f506ea54b40e34f18414ff43392baff9dc754
SHFMT_VERSION=3.15.0
SHFMT_SHA256=f2492d84c0608cccadabf7b1f94f0b669352f17c5d19ecac5f1418b6835f5e41
GITLEAKS_VERSION=8.30.1
GITLEAKS_SHA256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
HADOLINT_VERSION=2.15.1
HADOLINT_SHA256=c7187db94eeeeca956519a6af171adc31453941a1e777961f6e680f697c8c507
TRIVY_VERSION=0.76.2
TRIVY_SHA256=bc0fc726e017b8927a62b2d3531d7a84ee01769daf5c99ed866dced54089fdbf

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIR="${1:-$HOME/.cache/vault-gate-tools}"
mkdir -p "$DIR/bin" "$DIR/dl"

fetch_binary() { # name url sha256 archive-member
  local name="$1" url="$2" sha="$3" member="$4" file="$DIR/dl/$1.tar.gz"
  curl -fsSL "$url" -o "$file"
  echo "$sha  $file" | sha256sum -c - >/dev/null || {
    echo "install-gate-tools: checksum mismatch for $name" >&2
    exit 1
  }
  tar -xzf "$file" -C "$DIR/bin" "$member"
}

python3 -m venv "$DIR/venv"
"$DIR/venv/bin/pip" install -q --disable-pip-version-check --require-hashes -r "$ROOT/ci-tools/requirements.txt"
(cd "$ROOT/ci-tools" && npm ci --ignore-scripts --no-audit --no-fund)
fetch_binary actionlint \
  "https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/actionlint_${ACTIONLINT_VERSION}_linux_amd64.tar.gz" \
  "$ACTIONLINT_SHA256" actionlint
fetch_binary vale \
  "https://github.com/errata-ai/vale/releases/download/v${VALE_VERSION}/vale_${VALE_VERSION}_Linux_64-bit.tar.gz" \
  "$VALE_SHA256" vale
fetch_binary gitleaks \
  "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" \
  "$GITLEAKS_SHA256" gitleaks
fetch_binary trivy \
  "https://github.com/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz" \
  "$TRIVY_SHA256" trivy
curl -fsSL "https://github.com/hadolint/hadolint/releases/download/v${HADOLINT_VERSION}/hadolint-linux-x86_64" -o "$DIR/dl/hadolint"
echo "$HADOLINT_SHA256  $DIR/dl/hadolint" | sha256sum -c - >/dev/null || {
  echo "install-gate-tools: checksum mismatch for hadolint" >&2
  exit 1
}
install -m 755 "$DIR/dl/hadolint" "$DIR/bin/hadolint"
curl -fsSL "https://github.com/koalaman/shellcheck/releases/download/v${SHELLCHECK_VERSION}/shellcheck-v${SHELLCHECK_VERSION}.linux.x86_64.tar.xz" -o "$DIR/dl/shellcheck.tar.xz"
echo "$SHELLCHECK_SHA256  $DIR/dl/shellcheck.tar.xz" | sha256sum -c - >/dev/null || {
  echo "install-gate-tools: checksum mismatch for shellcheck" >&2
  exit 1
}
tar -xJf "$DIR/dl/shellcheck.tar.xz" -C "$DIR/dl" "shellcheck-v${SHELLCHECK_VERSION}/shellcheck"
install -m 755 "$DIR/dl/shellcheck-v${SHELLCHECK_VERSION}/shellcheck" "$DIR/bin/shellcheck"
curl -fsSL "https://github.com/mvdan/sh/releases/download/v${SHFMT_VERSION}/shfmt_v${SHFMT_VERSION}_linux_amd64" -o "$DIR/dl/shfmt"
echo "$SHFMT_SHA256  $DIR/dl/shfmt" | sha256sum -c - >/dev/null || {
  echo "install-gate-tools: checksum mismatch for shfmt" >&2
  exit 1
}
install -m 755 "$DIR/dl/shfmt" "$DIR/bin/shfmt"

echo "Add the tools to PATH:"
echo "  export PATH=\"$DIR/bin:$DIR/venv/bin:$ROOT/ci-tools/node_modules/.bin:\$PATH\""
