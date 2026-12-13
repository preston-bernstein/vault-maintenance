---
reviewed: 2026-12-13
---
# Threat model

vault-maintenance is a read-only command-line tool. It scans a folder of Markdown notes, checks wiki-links and index pages, and writes
one Markdown report. Optionally it asks a model provider to suggest fixes for broken links. In production it runs as a
daily batch job on a private Kubernetes cluster. It has no server, no login and no database. The job manifests live
outside this repo, so cluster controls are described in words only.

## Assets
- Vault notes: private text the tool reads. They sit in the folder named by `vaultPath` in the config file.
- Model provider API key: `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, read from the environment in `src/adapters/ai-providers/index.ts`.
- Vault file names and broken-link text: sent to the provider when AI is on, built in `src/core/ai-suggestions.ts`.
- Report and run logs: written into the vault by `src/adapters/report-writer.ts` and `src/adapters/logging/logger.ts`.
- Source integrity: the pinned commit the production job builds, and the CI that gates `main`.
- Repo contents: this repo is public, so it must hold no private paths, hosts or secrets (`tests/no-private-infra.test.ts`).

## Entry points / trust boundaries
- E1 Command-line flags and env (`src/cli.ts`). Callers: the operator or the scheduled job. It trusts them fully. Boundary: none.
- E2 Config JSON file (`--config`, `src/adapters/config.ts`). Written by the operator. Coerced by `src/core/config-merge.ts`.
- E3 Vault files (`src/adapters/vault-fs/vault-files.ts`, `src/adapters/scanner.ts`). Note text and names are untrusted
  input, since notes may hold pasted web text or synced content. Boundary: vault disk to parser.
- E4 Phase handoff files (`--input`, `src/adapters/serialization-files.ts`). Scan or analysis JSON from a prior run.
  Trusted as if the tool wrote it. Boundary: disk to deserializer.
- E5 Model provider reply (`src/adapters/ai-providers/`, parsed in `src/core/ai-suggestions.ts`). Untrusted text from an
  external API. Boundary: network to report. Only reachable with `--ai` or `ai.enabled`.
- E6 Output writes (`--output`, `--log-dir`, the report folder). The tool writes to paths the operator names.
- E7 CI triggers: pull requests and pushes to `main` (`.github/workflows/ci.yml`, `.github/workflows/pr-title.yml`). PR
  authors are less trusted than maintainers. Boundary: forked or branch code to the runner.
- E8 Production build step: the scheduled job fetches the pinned source archive and installs packages from the public
  registry. Boundary: internet to the build container.
- E9 `Dockerfile`: an image recipe. The production job does not use it (see `AGENTS.md`), but anyone may build it.

## Threats
- T1 (E1, elevation) A flag or env value makes the tool act beyond read and report, for example `--apply`.
- T2 (E2, tampering) A crafted config points `vaultPath`, `reportFolder` or `logDir` at a sensitive folder, or sets a bad type.
- T3 (E3, tampering) A hostile note or file name steers the scan outside the vault, for example through a symlink or `..`.
- T4 (E3, denial of service) An oversized vault or file, or pathological link text exhausts memory or CPU.
- T5 (E3, tampering) Note text is copied into the Markdown report. Crafted names or link text could inject links or markup.
- T6 (E4, tampering) A forged scan or analysis JSON passed to `--input` feeds bad data into the report phase.
- T7 (E5, tampering) A hostile note steers the model through the prompt (prompt injection), so a reply gives bad suggestions.
- T8 (E5, information disclosure) With AI on, the full vault file list and link context go to a third party. The provider
  error text is also logged.
- T9 (E5, tampering) A malformed or oversized reply breaks the parser or inserts untrusted text into the report.
- T10 (E6, repudiation) Runs leave no durable record, so a bad report cannot be traced to a run.
- T11 (E6, tampering) The report or log is written over an existing file, or into an unintended folder.
- T12 (E7, elevation) A malicious PR or workflow change steals a CI token or runs injected shell.
- T13 (E8, tampering) A tampered source archive or package runs code in the build step (supply chain).
- T14 (E9, elevation) The container image runs as root or from a mutable base image.
- T15 (E2, information disclosure) A real vault path or API key is committed to this public repo.
- T16 (E8, tampering) A compromised dependency update lands through the lockfile or an automated update PR.

## Mitigations
- T1 mitigated: `--apply` exits with an error and nothing in `src/` writes to notes; the only writers are the report and log adapters, see `src/cli.ts`.
- T2 mitigated: `mergeConfig` coerces every field to a safe type and falls back to defaults in `src/core/config-merge.ts`, tested in `tests/config.test.ts`.
- T3 accepted risk: `vaultPath` is chosen by the operator, and the directory walk lists only regular files and does not follow symlinked folders, but no test proves that and file names are not checked against the vault root.
- T4 open: there is no size cap on a file or on the number of links; `READ_CONCURRENCY` in `src/adapters/scanner.ts` limits parallel reads only. Low risk because the input is the operator's own vault and the job has memory limits in the cluster manifest. Fix: skip files over a size limit.
- T5 open: `src/core/reporter.ts` writes link targets and file names into the report without escaping. Impact is limited to odd rendering in the operator's own notes app. Fix: escape or code-quote untrusted text in report sections.
- T6 open: `src/core/serialization.ts` parses `--input` JSON with an `as` cast and no schema check, against the rule in `AGENTS.md`. The file comes from the operator, so risk is low. Fix: validate with a schema and fail loudly.
- T7 accepted risk: a hostile note can only change which suggestions appear in the report, because `src/core/ai-suggestions.ts` keeps only suggestions that name a known broken link and meet a confidence floor, and the tool never applies a suggestion. A human reads the report. The production job keeps AI off.
- T8 accepted risk: AI is off by default (`DEFAULTS` in `src/core/config-merge.ts`, tested in `tests/config.test.ts`) and `SECURITY.md` says note text goes to the provider when it is on. The production job keeps AI off and the cluster blocks outbound traffic except the build step. Provider error text can reach the run log, which stays in the operator's own folder.
- T9 mitigated: `parseSuggestions` in `src/core/ai-suggestions.ts` extracts one JSON array, checks field types, drops unknown targets, and returns no suggestions on a parse error, tested in `tests/ai-suggester.test.ts`.
- T10 accepted risk: run logs are optional (`logDir`) and the report is date-stamped, which is enough for a single-operator batch job (`src/adapters/logging/logger.ts`).
- T11 mitigated: `writeReport` adds a numeric suffix for a second same-day report instead of overwriting in `src/adapters/report-writer.ts`. The `--output` flag can still overwrite a file the operator names, which is accepted because the operator owns the command line. In production the notes volume is mounted read-only except the report folder, per the job manifest kept outside this repo.
- T12 mitigated: workflows set `permissions: contents: read`, pin every action to a full SHA, use `persist-credentials: false`, avoid `pull_request_target`, and pass the PR title through `env:` in `.github/workflows/ci.yml` and `.github/workflows/pr-title.yml`. The checks `scripts/workflow-check.py` and `scripts/gha-validate.sh` (actionlint and zizmor) run in CI.
- T13 accepted risk: the production build fetches the source by full commit hash and installs with `npm ci --ignore-scripts` from `package-lock.json`, in a container with a read-only root and dropped capabilities, behind an egress allow list. The archive has no separate checksum. Those controls are in the job manifest outside this repo.
- T14 mitigated: the final image stage runs as `USER 1000:1000` and both stages use a digest-pinned base image in `./Dockerfile`, with `.dockerignore` keeping secrets out of the build context.
- T15 mitigated: `tests/no-private-infra.test.ts` fails on private addresses, internal names and host aliases in tracked files, and `SECURITY.md` tells users to keep real config local. The `.gitignore` excludes `.env` files.
- T16 open: dependencies use caret ranges and Dependabot version PRs are off here (`open-pull-requests-limit: 0` in `.github/dependabot.yml`), so updates rely on Renovate through `renovate.json`. This repo's `ci.yml` has no explicit dependency audit step; a shared workflow may add one but that was not checked. Fix: add `npm audit` or an equivalent gate.

## LLM / agent threats
The signal: the repo calls a model provider. `src/adapters/ai-providers/claude.ts` and
`src/adapters/ai-providers/openai.ts` send one prompt and read one text reply. It is a single call, not an agent. The
model has no tools, no memory and no loop. Its reply is parsed as data and printed in a report.

OWASP Top 10 for LLM Applications 2026, items that apply:
- Prompt injection: note text and file names go into the prompt (`src/core/ai-suggestions.ts`). A hostile note could
  bend the suggestions. Effect is limited to report text, see T7.
- Sensitive information disclosure: the vault file list and link context leave the machine when AI is on, see T8.
  Off by default. Run it only on vaults the operator is willing to share with the provider.
- Excessive agency: none today. The model cannot call tools, and `--apply` is not implemented, see T1. If `--apply` is
  built later, suggestions must pass a human check before any write.
- Improper output handling: the reply is treated as untrusted. It is shape-checked and shown, never run or written to
  notes, see T9 and T5.
- Unbounded consumption: the prompt lists up to `maxSuggestions` broken links but the whole file list. A large vault
  gives a large prompt and cost. Capped output is `max_tokens: 1024`. Accepted for a manual or daily job.
- Supply chain: the Anthropic SDK is a pinned npm dependency, see T13 and T16. The OpenAI path uses plain `fetch`.

Lethal trifecta for the single AI call (private data, untrusted content, external communication):
- Private data: held. The vault file list is in the prompt.
- Untrusted content: held. Note text and names are untrusted.
- External communication: held, but only to the chosen provider, and only with AI on. The reply cannot trigger further
  calls or writes.
- The cut: the model has no action channel, so a successful injection cannot exfiltrate data or change files. The
  production job also keeps AI off, which removes the call entirely.
