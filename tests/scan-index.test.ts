import { describe, it, expect } from 'vitest';
import {
  getMarkdownFileCount,
  getMarkdownFiles,
  indexFiles,
} from '../src/core/scan-index.js';
import type { ScanResult, VaultFile } from '../src/core/types.js';

const file = (relativePath: string): VaultFile => ({
  relativePath,
  name: relativePath.replace(/^.*\//, '').replace(/\.[^.]+$/, ''),
  absolutePath: `/v/${relativePath}`,
});

const indexes = indexFiles(
  [
    '/v/A/Note.md',
    '/v/B/Note.md',
    '/v/B/pic.png',
    '/v/.obsidian/x.json',
    '/v/Skip/Hidden.md',
  ],
  '/v',
  ['.obsidian/**', 'Skip/**'],
);

describe('indexFiles', () => {
  it('keeps excluded files out of every index', () => {
    expect(indexes.files.map((f) => f.relativePath)).toEqual([
      'A/Note.md',
      'B/Note.md',
      'B/pic.png',
    ]);
    expect([...indexes.fileIndex.keys()]).toEqual([
      'A/Note.md',
      'B/Note.md',
      'B/pic.png',
    ]);
  });

  it('lists the markdown files only in mdFiles', () => {
    expect(indexes.mdFiles.map((f) => f.relativePath)).toEqual([
      'A/Note.md',
      'B/Note.md',
    ]);
  });

  it('indexes by name without the extension, keeping duplicates', () => {
    expect(indexes.nameIndex.get('Note')?.map((f) => f.relativePath)).toEqual([
      'A/Note.md',
      'B/Note.md',
    ]);
    expect(indexes.nameIndex.get('pic')).toHaveLength(1);
  });

  it('indexes by file name with the extension', () => {
    expect([...indexes.filenameIndex.keys()]).toEqual(['Note.md', 'pic.png']);
    expect(indexes.filenameIndex.get('Note.md')).toHaveLength(2);
    expect(indexes.filenameIndex.get('pic.png')?.[0].absolutePath).toBe(
      '/v/B/pic.png',
    );
  });
});

describe('indexFiles result shape', () => {
  it('builds a VaultFile with all three fields', () => {
    expect(indexes.fileIndex.get('B/pic.png')).toEqual({
      relativePath: 'B/pic.png',
      name: 'pic',
      absolutePath: '/v/B/pic.png',
    });
  });
});

describe('markdown helpers', () => {
  const files = [file('a.md'), file('b.png'), file('c.md')];
  const withList = {
    files,
    mdFiles: [file('only.md')],
  } as unknown as ScanResult;
  const withoutList = { files } as unknown as ScanResult;

  it('uses the stored mdFiles list when present', () => {
    expect(getMarkdownFiles(withList)).toEqual([file('only.md')]);
    expect(getMarkdownFileCount(withList)).toBe(1);
  });

  it('counts a stored empty list as empty', () => {
    const scan = { files, mdFiles: [] } as unknown as ScanResult;
    expect(getMarkdownFiles(scan)).toEqual([]);
    expect(getMarkdownFileCount(scan)).toBe(0);
  });

  it('falls back to filtering files when there is no list', () => {
    expect(getMarkdownFiles(withoutList).map((f) => f.relativePath)).toEqual([
      'a.md',
      'c.md',
    ]);
    expect(getMarkdownFileCount(withoutList)).toBe(2);
  });

  it('counts zero when no file is markdown', () => {
    const scan = { files: [file('b.png')] } as unknown as ScanResult;
    expect(getMarkdownFileCount(scan)).toBe(0);
  });
});
