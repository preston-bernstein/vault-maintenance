import { describe, it, expect } from 'vitest';
import {
  isMarkdownFile,
  lastPathSegment,
  matchesExclude,
  stripMdExtension,
  toRelativePath,
} from '../src/core/vault-paths.js';

describe('matchesExclude', () => {
  it('matches a path equal to the pattern', () => {
    expect(matchesExclude('notes/a.md', ['notes/a.md'])).toBe(true);
  });

  it('matches a path equal to a pattern that regex would read as a quantifier', () => {
    expect(matchesExclude('dir/file?.md', ['dir/file?.md'])).toBe(true);
  });

  it('matches a bare name at the root and in any folder', () => {
    expect(matchesExclude('.DS_Store', ['.DS_Store'])).toBe(true);
    expect(matchesExclude('a/b/.DS_Store', ['.DS_Store'])).toBe(true);
  });

  it('does not match a bare name that is only the tail of another name', () => {
    expect(matchesExclude('a/foo.DS_Store', ['.DS_Store'])).toBe(false);
    expect(matchesExclude('x.DS_Store', ['.DS_Store'])).toBe(false);
  });

  it('matches a folder glob at any depth', () => {
    expect(matchesExclude('.obsidian/a', ['.obsidian/**'])).toBe(true);
    expect(matchesExclude('.obsidian/a/b/c.json', ['.obsidian/**'])).toBe(true);
    expect(matchesExclude('other/.obsidian/a', ['.obsidian/**'])).toBe(false);
  });

  it('lets a single star stop at a slash', () => {
    expect(matchesExclude('a.md', ['*.md'])).toBe(true);
    expect(matchesExclude('dir/a.md', ['*.md'])).toBe(false);
    expect(matchesExclude('dir/a.md', ['dir/*.md'])).toBe(true);
    expect(matchesExclude('dir/sub/a.md', ['dir/*.md'])).toBe(false);
  });
});

describe('matchesExclude patterns', () => {
  it('treats dots and other regex characters as plain characters', () => {
    expect(matchesExclude('dir/aXmd', ['dir/a.md'])).toBe(false);
    expect(matchesExclude('dir/a(1).md', ['dir/a(1).md'])).toBe(true);
    expect(matchesExclude('dir/a+b.md', ['dir/a+b.*'])).toBe(true);
    expect(matchesExclude('dir/aab.md', ['dir/a+b.*'])).toBe(false);
  });

  it('does not match a path with a pattern that has a slash and no star', () => {
    expect(matchesExclude('x/a/b.md', ['a/b.md'])).toBe(false);
  });

  it('is false for an empty pattern list and true when any pattern matches', () => {
    expect(matchesExclude('a.md', [])).toBe(false);
    expect(matchesExclude('a.md', ['b.md', 'a.md'])).toBe(true);
  });

  it('gives the same answer when a pattern is used twice', () => {
    expect(matchesExclude('x/y.md', ['x/*.md'])).toBe(true);
    expect(matchesExclude('x/y.md', ['x/*.md'])).toBe(true);
    expect(matchesExclude('z/y.md', ['x/*.md'])).toBe(false);
  });
});

describe('path helpers', () => {
  it('returns the part after the last slash', () => {
    expect(lastPathSegment('Folder/Page One')).toBe('Page One');
    expect(lastPathSegment('A/B/C')).toBe('C');
  });

  it('returns the whole string when it has no slash', () => {
    expect(lastPathSegment('Page')).toBe('Page');
  });

  it('returns an empty string for a non-string', () => {
    expect(lastPathSegment(undefined as unknown as string)).toBe('');
  });

  it('returns an empty string after a trailing slash', () => {
    expect(lastPathSegment('A/')).toBe('');
  });

  it('computes a path relative to the vault root', () => {
    expect(toRelativePath('/v/a/b.md', '/v')).toBe('a/b.md');
  });

  it('tells markdown files by their ending', () => {
    expect(isMarkdownFile('a.md')).toBe(true);
    expect(isMarkdownFile('a.md.png')).toBe(false);
    expect(isMarkdownFile('a.mdx')).toBe(false);
  });

  it('strips only a trailing .md', () => {
    expect(stripMdExtension('a/b.md')).toBe('a/b');
    expect(stripMdExtension('a.md/b')).toBe('a.md/b');
    expect(stripMdExtension('a.png')).toBe('a.png');
  });
});
