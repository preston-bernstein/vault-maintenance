# Plan: Run the vault maintenance job on the core VM

## Approach
Add six files: five under `deploy/core/` and one vitest file. A systemd timer starts a oneshot service at 06:00. The service runs the CLI in a locked-down Docker container. A deploy script on the operator's machine ships the committed source to core-agent, builds the image there, and installs the units. The work lands as one step, with the guard test written first so it fails until the files exist.

## Design decisions
- Use Docker (Apache-2.0) for isolation. Rejected: running Node directly on the VM. The container gives no network, a read-only root, and no capabilities.
- Use systemd (LGPL-2.1+) for scheduling. Rejected: cron. `RequiresMountsFor`, `Persistent=true`, and `SuccessExitStatus` have no cron equivalent.
- Build the image on the VM with `git archive HEAD` piped over ssh. Rejected: pushing an image to a registry. A registry adds a service and copies the code elsewhere. `git archive` also builds only committed files and leaves out `node_modules`.
- Use OpenSSH (BSD) for transport with plain `ssh` and `scp`. Rejected: Ansible. One host and five files do not need it.
- Install config at `/etc/vault-maintenance/config.json` and mount it at `/config/config.json:ro`. Pass `--config /config/config.json` after the image name. Rejected: baking config into the image. A config change then needs no rebuild.
- Tag the image `vault-maintenance:latest`. Rejected: per-commit tags. Only one version ever runs, and the rebuild replaces it.
- Write the guard test with plain string checks on file text. Rejected: a YAML or unit-file parser. The checks are small and need no new dependency.
- Make deploy idempotent with `install -m`, `systemctl daemon-reload`, and `systemctl enable --now`. A second run rebuilds the image and rewrites the same files.
- Run `npm ci --omit=dev --ignore-scripts` in the final stage. Dev hooks such as husky then cannot fail the build.

## Architecture
```
operator machine                         core VM (core-agent)
deploy.sh
  git archive HEAD --ssh--> /tmp/vm-XXXX (remote temp dir)
  scp units + config -----> /tmp/vm-XXXX
                             docker build -> vault-maintenance:latest
                             install (root:root) ->
                               /etc/systemd/system/vault-maintenance.{service,timer}
                               /etc/vault-maintenance/config.json
                             systemctl daemon-reload; enable --now timer

06:00 daily:
 timer -> service (oneshot) -> docker run --rm --network none --read-only ...
   /mnt/nas/obsidian-vault (NFS rw) -> /vault
   /etc/vault-maintenance/config.json -> /config/config.json (ro)
   exit 0 ok | exit 1 issues (treated as success) | exit 2 failure
```
The report goes to `/vault/Vault Reports/YYYY-MM-DD.md`.

## Data model
No data model changes.

## API / interface contract
- `deploy.sh`: `SSH_HOST=<host> ./deploy/core/deploy.sh`. The default host is `core-agent`. It exits non-zero on any failure because of `set -euo pipefail`.
- Container: entrypoint `node dist/cli.js`. The service passes `--config /config/config.json`. Exit codes are 0, 1, and 2, as the CLI defines them.
- Service `ExecStart` flags: `--rm`, `--network none`, `--read-only`, `--tmpfs /tmp`, `--cap-drop ALL`, `--security-opt no-new-privileges`. Mounts: the vault at `/vault` and the config read-only. Nothing else is mounted.
- Test failures: a missing file throws on read. A missing string fails an assertion that names the string.

## Integration points
- `deploy/core/Dockerfile` - build stage runs `npm ci` and `npm run build`. The final stage runs on `node:22-bookworm-slim`, installs production dependencies only, copies `dist/`, sets `USER node`, and sets the entrypoint.
- `deploy/core/config.json` - vaultPath `/vault`, the four exclude patterns, reportFolder `Vault Reports`, indexCheckDepth 2, ai.enabled false.
- `deploy/core/vault-maintenance.service` - oneshot unit with `RequiresMountsFor`, `SuccessExitStatus=1`, and the hardened `docker run`.
- `deploy/core/vault-maintenance.timer` - `OnCalendar=*-*-* 06:00:00` and `Persistent=true`.
- `deploy/core/deploy.sh` - the deploy script, with a trap that removes the local and remote temp dirs.
- `tests/deploy-core.test.ts` - reads the files and asserts the network flag, the read-only flag, the vault path, `SuccessExitStatus=1`, and the default host. It also checks the other required timer and Dockerfile strings. It fails before the files exist.

## New abstractions
None.

## Technology choices
None. The repo already uses Node 22, npm, and vitest. Docker, systemd, and OpenSSH come from the brief and the VM. None is on a Radar, since no Radar entry was supplied.

## Risk areas
- NFS permissions: the container runs as uid 1000 (`node`). The NFS export may reject writes from that uid, and the report write would then fail. I cannot check this. The first real run will show it.
- Sudo on the VM: `deploy.sh` needs root to install units and run docker. I assume the ssh user has passwordless sudo. If not, the deploy stops with an error.
- Git state: `git archive HEAD` ships only committed work. Uncommitted edits are not deployed. The script should print the commit it ships.
- Build scripts: `npm ci` in the final stage may need lifecycle scripts that `--ignore-scripts` skips. The build stage keeps scripts on, and `dist/` is copied from it.
- Config path: the service depends on the CLI's `--config` flag taking the mounted path. The README documents it. Nobody has run it in the container.
