// The hook and CI run the gates that match this repo, through the pinned gate bundle (core rules core-gates-fetched
// and core-gates-matching). Copy as tests/pack-gates.test.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const read = (path: string): string =>
  readFileSync(resolve(root, path), 'utf8');

const REUSABLE =
  /uses:\s*preston-bernstein\/ci-workflows\/\.github\/workflows\/gates\.yml@([0-9a-f]{40})\b/g;
// Gate scripts the bundle supplies; a copy in scripts/ would drift from the pinned one.
const COPIES = [
  'core-validate.sh',
  'shell-validate.sh',
  'writing-validate.sh',
  'logging-check.py',
  'obs-check.py',
  'git-workflow-validate.sh',
  'gw-check.py',
  'commitlint.config.json',
];

const pinnedSha = (): string => {
  const found = /^GATES_SHA=([0-9a-f]{40})$/m.exec(read('.gates-pin'));
  expect(found, '.gates-pin has no 40-character GATES_SHA').not.toBeNull();
  return found?.[1] ?? '';
};

describe('the gates run through the pinned bundle', () => {
  it('runs every matching gate in the pre-commit hook', () => {
    expect(read('.githooks/pre-commit')).toMatch(
      /scripts\/gates\.sh"? run --matching\b/,
    );
  });

  it('calls the reusable gates workflow at the pinned commit', () => {
    const workflows = resolve(root, '.github/workflows');
    const shas = new Set(
      readdirSync(workflows)
        .filter((name) => name.endsWith('.yml'))
        .flatMap((name) =>
          [...read(`.github/workflows/${name}`).matchAll(REUSABLE)].map(
            (m) => m[1],
          ),
        ),
    );
    expect(
      shas.size,
      'no workflow calls ci-workflows gates.yml',
    ).toBeGreaterThan(0);
    expect([...shas]).toEqual([pinnedSha()]);
  });

  it('has the gate runner', () => {
    expect(existsSync(resolve(root, 'scripts/gates.sh'))).toBe(true);
  });

  it.each(COPIES)('has no copy of scripts/%s', (script) => {
    expect(
      existsSync(resolve(root, 'scripts', script)),
      `scripts/${script} is a stale copy`,
    ).toBe(false);
  });
});
