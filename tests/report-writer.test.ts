import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { writeReport } from '../src/adapters/report-writer.js';

const DAY = new Date('2026-02-08T14:30:00');

let dirs: string[] = [];

async function vaultWith(files: string[]): Promise<string> {
  const vault = await mkdtemp(join(tmpdir(), 'vm-writer-'));
  dirs.push(vault);
  await mkdir(join(vault, 'Reports'));
  for (const name of files) await writeFile(join(vault, 'Reports', name), 'x');
  return vault;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  dirs = [];
});

describe('writeReport file naming', () => {
  it('uses the plain date for the first report of the day', async () => {
    const vault = await vaultWith([]);
    const path = await writeReport('body', vault, 'Reports', DAY);
    expect(basename(path)).toBe('2026-02-08.md');
    expect(await readFile(path, 'utf-8')).toBe('body');
  });

  it('creates the report folder, nested, when it is missing', async () => {
    const vault = await mkdtemp(join(tmpdir(), 'vm-writer-'));
    dirs.push(vault);
    const path = await writeReport('body', vault, 'A/B/Reports', DAY);
    expect(path).toBe(join(vault, 'A/B/Reports', '2026-02-08.md'));
  });

  it('counts only markdown files of the same day when it picks the suffix', async () => {
    const vault = await vaultWith([
      '2026-02-08.md',
      '2026-02-08-2.md',
      '2026-02-08.txt',
      '2026-02-09.md',
      'notes.md',
      'x2026-02-08.md',
    ]);
    const path = await writeReport('body', vault, 'Reports', DAY);
    expect(basename(path)).toBe('2026-02-08-3.md');
  });

  it('does not count another day or a non-markdown file as a same-day report', async () => {
    const vault = await vaultWith(['2026-02-09.md', '2026-02-08.txt']);
    const path = await writeReport('body', vault, 'Reports', DAY);
    expect(basename(path)).toBe('2026-02-08.md');
  });
});
