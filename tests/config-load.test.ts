import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/adapters/config.js';
import { DEFAULTS, mergeConfig } from '../src/core/config-merge.js';

const warnings: string[] = [];

function captureStderr(): void {
  warnings.length = 0;
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    warnings.push(String(chunk));
    return true;
  });
}

const SAMPLE_CONFIG = resolve(
  import.meta.dirname,
  '..',
  'config',
  'vault-maintenance.config.json',
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadConfig', () => {
  it('reads config/vault-maintenance.config.json when no path is given', async () => {
    captureStderr();
    const expected = mergeConfig(
      JSON.parse(readFileSync(SAMPLE_CONFIG, 'utf-8')),
    );
    expect(expected.reportFolder).not.toBe(DEFAULTS.reportFolder);

    expect(await loadConfig()).toEqual(expected);
    expect(warnings).toEqual([]);
  });

  it('merges the file at the given path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vm-config-'));
    try {
      const path = join(dir, 'c.json');
      await writeFile(path, JSON.stringify({ vaultPath: '/my/vault' }));
      captureStderr();
      expect((await loadConfig(path)).vaultPath).toBe('/my/vault');
      expect(warnings).toEqual([]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it('returns the defaults, silently, for a missing file', async () => {
    captureStderr();
    expect(await loadConfig('/no/such/dir/config.json')).toEqual(DEFAULTS);
    expect(warnings).toEqual([]);
  });

  it('returns the defaults and warns for invalid JSON', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vm-config-'));
    try {
      const path = join(dir, 'c.json');
      await writeFile(path, '{ not json');
      captureStderr();
      expect(await loadConfig(path)).toEqual(DEFAULTS);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(
        /^Warning: failed to load config \(.+\), using defaults\n$/,
      );
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe('loadConfig failures', () => {
  it('warns when the path is a directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vm-config-'));
    try {
      captureStderr();
      expect(await loadConfig(dir)).toEqual(DEFAULTS);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('Warning: failed to load config (');
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it('returns a copy, so a caller cannot change the defaults', async () => {
    const config = await loadConfig('/no/such/dir/config.json');
    expect(config).not.toBe(DEFAULTS);
  });
});
