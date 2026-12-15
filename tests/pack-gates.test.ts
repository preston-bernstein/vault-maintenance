import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (path: string): string =>
  readFileSync(resolve(root, path), 'utf8');

// Every stack pack this repo uses, with the scripts its gate step must run.
// preflight.py --packs lists the packs; the last test keeps this table in step with it.
const PACK_SCRIPTS: Record<string, string[]> = {
  core: ['core-validate.sh'],
  'core-logic': ['core-logic-validate.sh'],
  'git-workflow': ['git-workflow-validate.sh'],
  layout: ['layout-validate.sh'],
  'repo-governance': ['repo-governance-validate.sh'],
  'supply-chain': ['supply-chain-validate.sh'],
  writing: ['writing-validate.sh'],
  docker: ['docker-validate.sh'],
  // The pack's obs-check.py holds a private registry name, so it cannot sit in this public repo.
  logging: ['logging-check.py'],
  shell: ['shell-validate.sh'],
  'github-actions': ['gha-validate.sh'],
  'javascript-node': ['js-validate.sh'],
  typescript: ['ts-validate.sh'],
};

const preflight = resolve(
  homedir(),
  'dev/agent-config/skills/stack-grounding/scripts/preflight.py',
);

describe('gate steps', () => {
  for (const where of ['.githooks/pre-commit', '.github/workflows/ci.yml']) {
    for (const [pack, scripts] of Object.entries(PACK_SCRIPTS)) {
      it(`${where} has a step for the ${pack} pack`, () => {
        for (const script of scripts) {
          expect(read(where), `no step runs scripts/${script}`).toContain(
            `scripts/${script}`,
          );
          expect(
            existsSync(resolve(root, 'scripts', script)),
            `scripts/${script} is missing`,
          ).toBe(true);
        }
      });
    }
  }

  // The pack's obs-check.py imports yaml, so the gate venv must carry a hash-pinned PyYAML.
  it('ci-tools/requirements.txt pins PyYAML with a hash', () => {
    expect(read('ci-tools/requirements.txt')).toMatch(
      /^pyyaml==\S+ --hash=sha256:[0-9a-f]{64}/im,
    );
  });

  // Needs the agent-config checkout, so it runs on the dev machine and not on the CI runner.
  it.skipIf(!existsSync(preflight))(
    'covers every pack that preflight says the repo uses',
    () => {
      const run = spawnSync('python3', [preflight, '.', '--packs'], {
        cwd: root,
        encoding: 'utf8',
      });
      expect(run.status, run.stderr).toBe(0);
      const used = run.stdout
        .split('\n')
        .map((l) => /\/packs\/([^/]+)\/pack\.yaml$/.exec(l.trim())?.[1])
        .filter((p): p is string => Boolean(p));
      expect(used.length).toBeGreaterThan(0);
      expect(used.filter((p) => !(p in PACK_SCRIPTS))).toEqual([]);
    },
  );
});
