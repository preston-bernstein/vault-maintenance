import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (path: string): string =>
  readFileSync(resolve(root, path), 'utf8');

// Every stack pack this repo uses. The pinned gate bundle (.gates-pin, scripts/gates.sh) runs the fetched ones by gate
// name; the rest keep their scripts in this repo. preflight.py --packs lists the packs; the last test keeps both tables
// in step with it.
const FETCHED_GATES: Record<string, string> = {
  core: 'core',
  layout: 'layout',
  'repo-governance': 'repo-governance',
  'supply-chain': 'supply-chain',
  writing: 'writing',
  docker: 'docker',
  logging: 'logging',
  shell: 'shell',
  'github-actions': 'gha',
};

const LOCAL_SCRIPTS: Record<string, string[]> = {
  'core-logic': ['core-logic-validate.sh'],
  'git-workflow': ['git-workflow-validate.sh'],
  'javascript-node': ['js-validate.sh'],
  typescript: ['ts-validate.sh'],
};

// Every gate named on a `scripts/gates.sh run` line.
const gatesRunBy = (text: string): Set<string> =>
  new Set(
    [...text.matchAll(/scripts\/gates\.sh"? run ([a-z -]+)/g)].flatMap((m) =>
      (m[1] ?? '').split(/\s+/).filter(Boolean),
    ),
  );

const preflight = resolve(
  homedir(),
  'dev/agent-config/skills/stack-grounding/scripts/preflight.py',
);

const WHERE = ['.githooks/pre-commit', '.github/workflows/ci.yml'];

const fetchedPackRuns = (where: string, gate: string): void => {
  expect(
    gatesRunBy(read(where)).has(gate),
    `no \`scripts/gates.sh run ${gate}\``,
  ).toBe(true);
  expect(
    existsSync(resolve(root, 'scripts', `${gate}-validate.sh`)),
    `scripts/${gate}-validate.sh is a copy of a fetched gate`,
  ).toBe(false);
};

const localPackRuns = (where: string, scripts: string[]): void => {
  for (const script of scripts) {
    expect(read(where), `no step runs scripts/${script}`).toContain(
      `scripts/${script}`,
    );
    expect(
      existsSync(resolve(root, 'scripts', script)),
      `scripts/${script} is missing`,
    ).toBe(true);
  }
};

const packsPreflightLists = (): string[] => {
  const run = spawnSync('python3', [preflight, '.', '--packs'], {
    cwd: root,
    encoding: 'utf8',
  });
  expect(run.status, run.stderr).toBe(0);
  return run.stdout
    .split('\n')
    .map((l) => /\/packs\/([^/]+)\/pack\.yaml$/.exec(l.trim())?.[1])
    .filter((p): p is string => Boolean(p));
};

describe('gate steps', () => {
  it('pins the bundle to a full commit SHA and ships the fetch script', () => {
    expect(read('.gates-pin')).toMatch(/^GATES_SHA=[0-9a-f]{40}$/m);
    expect(existsSync(resolve(root, 'scripts/gates.sh'))).toBe(true);
  });

  for (const where of WHERE) {
    for (const [pack, gate] of Object.entries(FETCHED_GATES)) {
      it(`${where} runs the ${pack} pack through scripts/gates.sh`, () => {
        fetchedPackRuns(where, gate);
      });
    }
    for (const [pack, scripts] of Object.entries(LOCAL_SCRIPTS)) {
      it(`${where} has a step for the ${pack} pack`, () => {
        localPackRuns(where, scripts);
      });
    }
  }

  // Needs the agent-config checkout, so it runs on the dev machine and not on the CI runner.
  it.skipIf(!existsSync(preflight))(
    'covers every pack that preflight says the repo uses',
    () => {
      const used = packsPreflightLists();
      expect(used.length).toBeGreaterThan(0);
      expect(
        used.filter((p) => !(p in FETCHED_GATES) && !(p in LOCAL_SCRIPTS)),
      ).toEqual([]);
    },
  );
});
