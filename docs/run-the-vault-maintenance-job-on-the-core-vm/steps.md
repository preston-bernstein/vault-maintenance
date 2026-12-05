# Steps: Run the vault maintenance job on the core VM

## Prerequisites
None.

## Implementation steps

### Step 1: Add the core VM deploy files and the guard test
**What**: Write tests/deploy-core.test.ts first and watch it fail, then add the Dockerfile, config.json, service unit, timer unit, and deploy.sh under deploy/core/ until the test passes.
**Files**: tests/deploy-core.test.ts, deploy/core/Dockerfile, deploy/core/config.json, deploy/core/vault-maintenance.service, deploy/core/vault-maintenance.timer, deploy/core/deploy.sh
**Test**: Run `npx vitest run tests/deploy-core.test.ts`. It must fail before the deploy/core files exist, because the files cannot be read. It must pass once all five files exist. The test reads each file as text. It asserts these strings in the service unit: `--network none`, `--read-only`, `/mnt/nas/obsidian-vault`, `SuccessExitStatus=1`. It asserts `core-agent` in deploy.sh. It also asserts the other required strings: the Dockerfile base image, `USER node`, and the entrypoint; the config.json values, read through JSON.parse; `Type=oneshot`, `RequiresMountsFor=/mnt/nas/obsidian-vault`, and the other docker run flags in the service unit; `OnCalendar=*-*-* 06:00:00` and `Persistent=true` in the timer; and `set -euo pipefail`, `SSH_HOST`, `trap`, and `systemctl enable` in deploy.sh. To prove the guard works, remove each of the five key strings in turn, see the test fail, and restore it. Run `bash -n deploy/core/deploy.sh` to check the script syntax. Run `git diff --stat -- src` and confirm it shows no change.
**Covers**: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12, R13, R14, R15, R16, R17, R18, R19, R20, R21, R22, R23, R24, R25, R26, R27, R28, R29, R30
**Depends on**: none
**Parallelizable**: No

## Rollback plan
All steps reversible via git. The step only adds files and runs nothing on the VM. Delete the six new files to undo it.
