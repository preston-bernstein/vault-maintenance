# Requirements: Run the vault maintenance job on the core VM

## Problem statement
The vault maintenance job scans the Obsidian vault for link problems and writes a report. It ran daily at 06:00 through vault-maintenance.timer on an old Linux Mint desktop. That desktop is retired. The job now runs nowhere, so link problems go unnoticed. The core VM (ssh alias core-agent) already mounts the vault at /mnt/nas/obsidian-vault over NFS with read-write access. This feature runs the job there as a short-lived Docker container with no network. Private notes never leave the VM.

## Users / stakeholders
- The vault owner. They read the daily report and rely on the job running.
- The operator of the core VM. They run the deploy script and own the installed units.
- Developers of vault-maintenance. They keep the deploy files and the guard test correct.

## Functional requirements
R1. The system shall provide a Dockerfile at deploy/core/Dockerfile that uses multi-stage builds with node:22-bookworm-slim as the base image.
R2. The system shall run npm ci and npm run build in the build stage of the Dockerfile.
R3. The system shall install production dependencies only in the final stage of the Dockerfile.
R4. The system shall set USER node in the final stage of the Dockerfile.
R5. The system shall set the image entrypoint to node dist/cli.js.
R6. The system shall provide deploy/core/config.json with vaultPath /vault.
R7. The system shall list these excludePatterns in config.json: .obsidian/**, .claude/**, .DS_Store, and "Vault Reports/**".
R8. The system shall set reportFolder to "Vault Reports" in config.json.
R9. The system shall set indexCheckDepth to 2 in config.json.
R10. The system shall set ai.enabled to false in config.json.
R11. The system shall provide deploy/core/vault-maintenance.service with Type=oneshot.
R12. The service unit shall set RequiresMountsFor=/mnt/nas/obsidian-vault so that the job starts only when the vault is mounted.
R13. The service unit shall set SuccessExitStatus=1 so that exit code 1 (issues found) does not mark the unit failed.
R14. The service unit ExecStart shall run docker run with these flags: --rm, --network none, --read-only, --tmpfs /tmp, --cap-drop ALL, and --security-opt no-new-privileges.
R15. The service unit ExecStart shall mount only two paths: the vault at /vault, and config.json read-only.
R16. The system shall provide deploy/core/vault-maintenance.timer with OnCalendar=*-*-* 06:00:00 and Persistent=true.
R17. The system shall provide deploy/core/deploy.sh that targets the host core-agent by default and accepts an SSH_HOST override.
R18. deploy.sh shall start with set -euo pipefail.
R19. deploy.sh shall build the Docker image on the target host from the committed source.
R20. deploy.sh shall install the unit files and config.json on the host with root ownership.
R21. deploy.sh shall enable the timer.
R22. deploy.sh shall be idempotent: a second run on the same host shall end with the same installed state and no error.
R23. deploy.sh shall remove its temporary directories on exit through a trap.
R24. The system shall provide tests/deploy-core.test.ts, a vitest file that reads the deploy/core files.
R25. The test shall fail when the service unit lacks --network none.
R26. The test shall fail when the service unit lacks --read-only.
R27. The test shall fail when the service unit lacks the vault path /mnt/nas/obsidian-vault.
R28. The test shall fail when the service unit lacks SuccessExitStatus=1.
R29. The test shall fail when deploy.sh lacks the default host core-agent.
R30. The work shall land as exactly one step that adds the deploy/core files and the vitest file.

## Non-functional requirements
- The container has no network access, so note content cannot leave the VM through the job.
- The container root filesystem is read-only. Only /tmp (tmpfs) and the vault mount accept writes.
- The container drops all Linux capabilities and blocks privilege gain.
- The final image runs as the non-root user node.
- Installed units and config are root-owned, so the job user cannot alter them.
- The job runs at 06:00 daily, and Persistent=true runs a missed job after the VM starts again.

## Constraints
- The target host is the core VM, reached by the ssh alias core-agent.
- The vault lives at /mnt/nas/obsidian-vault on the host (NFS, read-write) and at /vault in the container.
- The CLI exits 0 for no issues, 1 for issues found, and 2 for error. The unit must treat 1 as success.
- The job reads its config through the CLI config file, mounted read-only.
- All new files live under deploy/core/, except the test at tests/deploy-core.test.ts.
- The build uses Node 22, npm ci, and npm run build, as the repo already defines.
- The directory is already a git repository.

## Out of scope
- Running the deploy.
- Changing anything in src/.
- Alert rules.
- AI suggestions. They stay off.
- Audit, safety-net, verification-only, or documentation-only steps.

## Acceptance criteria
1. deploy/core/Dockerfile exists, uses node:22-bookworm-slim, has more than one stage, and ends with USER node and an entrypoint of node dist/cli.js.
2. The final Dockerfile stage installs production dependencies only.
3. deploy/core/config.json parses as JSON and holds the exact values in R6 to R10.
4. vault-maintenance.service contains Type=oneshot, RequiresMountsFor=/mnt/nas/obsidian-vault, and SuccessExitStatus=1.
5. The ExecStart line contains every flag listed in R14.
6. The ExecStart line mounts the vault at /vault and config.json read-only, and mounts nothing else.
7. vault-maintenance.timer contains OnCalendar=*-*-* 06:00:00 and Persistent=true.
8. deploy.sh defaults to core-agent, honors SSH_HOST, sets set -euo pipefail, and uses a trap to clean temporary directories.
9. deploy.sh builds the image on the host, installs units and config root-owned, and enables the timer.
10. Two consecutive runs of deploy.sh against the same host leave the same installed state.
11. tests/deploy-core.test.ts passes with all files in place.
12. Before the deploy/core files exist, tests/deploy-core.test.ts fails.
13. The test fails when any one of these is removed: --network none, --read-only, the vault path, SuccessExitStatus=1, or the default host core-agent.
14. The change touches nothing under src/.
15. The change lands as one step.
