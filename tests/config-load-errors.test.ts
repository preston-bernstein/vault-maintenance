import { afterEach, describe, expect, it, vi } from 'vitest';

const failure = vi.hoisted(() => ({ error: undefined as unknown }));

vi.mock('node:fs/promises', async (importActual) => {
  const actual = await importActual<typeof import('node:fs/promises')>();
  return {
    ...actual,
    readFile: vi.fn(async () => {
      throw failure.error;
    }),
  };
});

import { loadConfig } from '../src/adapters/config.js';
import { DEFAULTS } from '../src/core/config-merge.js';

const written: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
});

async function loadWithFailure(error: unknown): Promise<unknown> {
  failure.error = error;
  written.length = 0;
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    written.push(String(chunk));
    return true;
  });
  return loadConfig('/any/path.json');
}

describe('loadConfig when the read fails with an odd error', () => {
  it('stays silent for an object whose code is ENOENT', async () => {
    expect(await loadWithFailure({ code: 'ENOENT' })).toEqual(DEFAULTS);
    expect(written).toEqual([]);
  });

  it('warns for an object whose code is not ENOENT', async () => {
    await loadWithFailure({ code: 'EACCES' });
    expect(written).toEqual([
      'Warning: failed to load config ([object Object]), using defaults\n',
    ]);
  });

  it('warns for an object that has no code', async () => {
    await loadWithFailure({});
    expect(written).toHaveLength(1);
  });

  it('warns for a thrown string, with the string as the reason', async () => {
    expect(await loadWithFailure('boom')).toEqual(DEFAULTS);
    expect(written).toEqual([
      'Warning: failed to load config (boom), using defaults\n',
    ]);
  });

  it('warns for a thrown null without crashing', async () => {
    expect(await loadWithFailure(null)).toEqual(DEFAULTS);
    expect(written).toEqual([
      'Warning: failed to load config (null), using defaults\n',
    ]);
  });

  it('warns for a thrown Error with its message', async () => {
    await loadWithFailure(new Error('disk gone'));
    expect(written).toEqual([
      'Warning: failed to load config (disk gone), using defaults\n',
    ]);
  });
});
