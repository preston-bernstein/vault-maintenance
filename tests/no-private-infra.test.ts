import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const self = 'tests/no-private-infra.test.ts';

// One RFC1918 address is allowed: it is not a real host, so a test can exercise private-address rejection.
const safeFixture = '172.16.0.1';

// Generic shapes, not a list of real values, so this file never embeds a sensitive literal.
const patterns: Record<string, RegExp> = {
  'private IPv4 (RFC1918)':
    /\b(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})\b/g,
  'Tailscale CGNAT address':
    /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}\b/g,
  'internal domain or MagicDNS name': /houseoflight|\.ts\.net\b/g,
  'SSH host alias':
    /\b(?:core|edge|agents|backup|media|apps|trading|vault|dev|ci|pve|nas|xps|pihole|desktop)-agent\b|\b(?:gpu-vm|rex-dev)\b/g,
  'NAS volume path': /\/volume\d\b/g,
  'private registry': /\bzot\./g,
  'NAS mount path': /\/mnt\/nas\b/g,
};

const trackedFiles = (): string[] =>
  execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(
      (name) => name && name !== self && !name.endsWith('package-lock.json'),
    );

const readText = (name: string): string => {
  try {
    return readFileSync(resolve(root, name), 'utf8');
  } catch {
    return ''; // a directory, a submodule or an unreadable path
  }
};

// A public repo must not hold home-network addresses or internal names. Scope is tracked files only,
// so a developer's local .env never trips it.
describe('no private infra details in tracked files', () => {
  it('finds no private address, internal name, host alias, NAS path or private registry', () => {
    const found: string[] = [];
    for (const name of trackedFiles()) {
      readText(name)
        .split('\n')
        .forEach((line, index) => {
          for (const [label, pattern] of Object.entries(patterns)) {
            for (const match of line.match(pattern) ?? []) {
              if (match !== safeFixture)
                found.push(`${name}:${index + 1}: ${label}`);
            }
          }
        });
    }
    expect(found).toEqual([]);
  });
});
