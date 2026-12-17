# AGENTS.md

last-reviewed: 2026-12-13

## Commands

- The one gate: `bash scripts/gates.sh run core` (file size, names, complexity, function length, parameters, nesting, duplication). Run it before you say a task is done.
- The dependency gate: `bash scripts/core-logic-validate.sh`. Core is `src/core` (pure logic, imports no I/O). Edges are `src/adapters`, `src/run-pipeline.ts` and `src/cli.ts`. Dependencies point from edge to core, never back. Contract: `.dependency-cruiser.cjs`.
- The git-workflow gate: `bash scripts/git-workflow-validate.sh` (Conventional Commits, branch `type/slug`, at most 15 files per commit, at most 800 lines and 30 files per PR). It needs `commitlint`, which `install-gate-tools.sh` installs in `.ci`. `tests/pack-gates.test.ts` fails when a pack the repo uses has no step in the hook and in CI.
- The layout gate: `bash scripts/gates.sh run layout` (root files, folder size and depth, junk, agent-file budget). Pack copy; do not edit it.
- The repo-governance gate: `bash scripts/gates.sh run repo-governance` (SECURITY.md, CODEOWNERS, update tool, license, threat model). Pack copy; do not edit it.
- The supply-chain gate: `bash scripts/gates.sh run supply-chain` (gitleaks, trivy vulnerabilities and licenses, update cooldown). `install-gate-tools.sh` installs gitleaks and trivy. It scans offline, so it needs a trivy DB under 14 days old: set `SC_TRIVY_CACHE_DIR`, or seed `~/.cache/trivy` with `trivy image --download-db-only`. Pack copy; do not edit it.
- The Docker gate: `bash scripts/gates.sh run docker` (digests, non-root USER, secrets, hadolint, trivy config). `install-gate-tools.sh` installs hadolint and trivy. Pack copy; do not edit it.
- The logging gate: `bash scripts/gates.sh run logging`.
- The shell gate: `bash scripts/gates.sh run shell` (bash -n, shellcheck, shfmt, bats). `install-gate-tools.sh` installs shellcheck and shfmt. Pack copy; do not edit it.
- The observability gate: `bash scripts/gates.sh run logging` also runs obs-check.py. This repo builds no HTTP service, so it finds nothing to check. It prints a note that no in-house registry is set; that is expected here.
- The workflow gate: `bash scripts/gates.sh run gha` (pin and permission checks, actionlint, zizmor).
- The writing gate: `bash scripts/gates.sh run writing` (vale, on files changed against main).
- The JavaScript gate: `bash scripts/js-validate.sh` (package check, eslint, tests).
- The TypeScript gate: `bash scripts/ts-validate.sh` (tsc, eslint, vitest).
- Install the gate tools once: `bash scripts/install-gate-tools.sh`, then add its PATH line to your shell.
- Turn on the hook once per clone: `git config core.hooksPath .githooks`. Never commit with `--no-verify`.

## Rules

- Reuse before you write. Search for an existing function or module first. Extend it instead of adding a near copy.
- Put variants in data and generic code. When two things differ only in a type or a value, write one function that takes it.
- Extract on the second real occurrence, not the first guess. Never merge code that looks alike but belongs to different domains.
- No boolean flag arguments. Two behaviors are two functions.
- Organize by domain (orders, billing, auth), not by kind (utils, helpers, managers). Dependencies point one way: edge to domain, never back.
- A function does one thing at one level of detail. Use guard clauses to return early. Keep it under 50 lines, under 10 branches, at most 4 parameters.
- Names say what a thing is or does. No `data`, `info`, `tmp`, `handle`, `process` as a whole name.
- Prefer composition and plain functions to inheritance. Keep side effects at the edges.
- Fail loudly: return or raise an error with context. Never swallow one. Comments say why, not what.
- Delete dead code and unused options. Concise means fewer concepts, not shorter names.
- A behavior change ships with a test that fails without it. Do not edit generated files; change the generator.
- Never edit a limit or a config to make a run pass. Fix the code. A waiver goes in `.core-allow` with a reason.

## GitHub Actions rules

- Pin every `uses:` to a full 40-character commit SHA with the version in a trailing comment. Dependabot keeps the pins current.
- Set `permissions: contents: read` at the top of every workflow. Raise it per job only where needed.
- Never put `${{ github.event... }}` or `${{ inputs.x }}` inside `run:`. Pass it through `env:`.
- Do not use `pull_request_target`. Set `persist-credentials: false` on checkout. Give every job `timeout-minutes`. No `secrets: inherit`.
- A new third-party action needs an entry in `.github/zizmor.yml`, added in review.

## JavaScript and TypeScript rules

- Use `===`, `const` and `let`, and ES modules with the `node:` prefix. Await or return every promise. Throw `Error` objects only.
- No `any`. No `@ts-ignore`. Parse outside data with a schema, not an `as` cast.
- Read `process.env` once at startup. Install from the lockfile with `npm ci`.
- Tests run with `npm test` (Vitest). A behavior change ships with a test that fails without it.

## How it runs

- Production is a scheduled container job. Its manifests are kept outside this repo. It builds a pinned commit of this repo. After a merge here, the pin there must move.
- The root `Dockerfile` is not used by that job.

## Traps

- The gate scripts are not in this repo. `scripts/gates.sh` fetches them at the commit in `.gates-pin` and checks every file against the bundle's SHA256SUMS. Change the pin with `bash scripts/gates.sh bump VERSION SHA`; never edit a gate. The git-workflow, core-logic, javascript-node and typescript scripts, `package-check.mjs` and `test-strength-check.py` stay in `scripts/` because the bundle does not ship them (the js and ts gates need `test-strength-check.py` beside them). Fix the code instead.
- No function baseline and no core config file exist: every function meets the core limits.
- The gate tools are pinned with hashes in `.ci/` and `scripts/install-gate-tools.sh`. Change a version and its hash together.
- `.github/workflows/ci.yml` runs each gate once. Do not add the same gate to a second job.
