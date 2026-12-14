import { afterEach, describe, expect, it, vi } from 'vitest';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanVault } from '../src/adapters/scanner.js';
import { captureStderr, withRunLog } from './output-capture.js';

let dirs: string[] = [];

async function vaultWith(files: Record<string, string>): Promise<string> {
  const vault = await mkdtemp(join(tmpdir(), 'vm-scan-'));
  dirs.push(vault);
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(vault, name), text);
  }
  return vault;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const d of dirs) {
    await chmod(join(d, 'locked.md'), 0o600).catch(() => {});
    await rm(d, { recursive: true, force: true });
  }
  dirs = [];
});

describe('scanVault reading in chunks', () => {
  it('reads every file once when there are more files than one chunk', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 70; i++)
      files[`n${String(i).padStart(2, '0')}.md`] = `[[T${i}]]`;
    const vault = await vaultWith(files);

    const scan = await scanVault({ vaultPath: vault, excludePatterns: [] });

    expect(scan.links).toHaveLength(70);
    expect(new Set(scan.links.map((l) => l.target)).size).toBe(70);
    expect(scan.links.map((l) => l.sourceFile)).toEqual(
      scan.mdFiles.map((f) => f.relativePath),
    );
  });

  it('reads exactly one chunk of files without repeating any', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 32; i++) files[`n${i}.md`] = `[[T${i}]]`;
    const vault = await vaultWith(files);
    const scan = await scanVault({ vaultPath: vault, excludePatterns: [] });
    expect(scan.links).toHaveLength(32);
  });
});

describe('scanVault progress and warnings', () => {
  it('prints progress on stderr when verbose', async () => {
    const vault = await vaultWith({ 'a.md': '[[B]] [[C]]', 'b.md': '' });
    const stderr = captureStderr();
    await scanVault({ vaultPath: vault, excludePatterns: [], verbose: true });
    expect(stderr).toEqual(['Scanned 2 files\n', 'Found 2 links\n']);
  });

  it('prints nothing on stderr by default', async () => {
    const vault = await vaultWith({ 'a.md': '[[B]]' });
    const stderr = captureStderr();
    await scanVault({ vaultPath: vault, excludePatterns: [] });
    expect(stderr).toEqual([]);
  });

  it('writes the progress to the run log, even when not verbose', async () => {
    const vault = await vaultWith({ 'a.md': '[[B]]' });
    captureStderr();
    const log = await withRunLog(async () => {
      await scanVault({ vaultPath: vault, excludePatterns: [] });
    });
    expect(log).toContain('Scanned 1 files\n');
    expect(log).toContain('Found 1 links\n');
  });
});

describe('scanVault unreadable files', () => {
  it('skips a file it cannot read and says which, when verbose', async () => {
    const vault = await vaultWith({
      'locked.md': '[[Lost]]',
      'ok.md': '[[Kept]]',
    });
    await chmod(join(vault, 'locked.md'), 0o000);
    const stderr = captureStderr();
    const scan = await scanVault({
      vaultPath: vault,
      excludePatterns: [],
      verbose: true,
    });
    expect(scan.links.map((l) => l.target)).toEqual(['Kept']);
    expect(stderr).toContain('Warning: failed to read locked.md, skipping\n');
  });

  it('skips an unreadable file without a word when not verbose', async () => {
    const vault = await vaultWith({
      'locked.md': '[[Lost]]',
      'ok.md': '[[Kept]]',
    });
    await chmod(join(vault, 'locked.md'), 0o000);
    const stderr = captureStderr();
    const scan = await scanVault({ vaultPath: vault, excludePatterns: [] });
    expect(scan.links).toHaveLength(1);
    expect(stderr).toEqual([]);
  });
});
