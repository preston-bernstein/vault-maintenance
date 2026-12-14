import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('node:fs/promises', async (importActual) => {
  const actual = await importActual<typeof import('node:fs/promises')>();
  return {
    ...actual,
    readdir: vi.fn(async () => {
      throw new Error('no list');
    }),
  };
});

import { writeReport } from '../src/adapters/report-writer.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('writeReport when the folder cannot be listed', () => {
  it('warns on stderr and writes the plain dated file', async () => {
    const vault = await mkdtemp(join(tmpdir(), 'vm-writer-'));
    const stderr = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);
    try {
      const path = await writeReport(
        'body',
        vault,
        'Reports',
        new Date('2026-02-08T14:30:00'),
      );
      expect(stderr).toHaveBeenCalledWith(
        'Failed to read report directory: no list\n',
      );
      expect(path).toBe(join(vault, 'Reports', '2026-02-08.md'));
      expect(await readFile(path, 'utf-8')).toBe('body');
    } finally {
      await rm(vault, { recursive: true });
    }
  });
});
