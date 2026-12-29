import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { parseWikiLinks } from '../src/core/wiki-links/wiki-link-parser.js';
import { groupBy } from '../src/core/collections/map-lists.js';
import { toISODateString } from '../src/core/formatting/format.js';
import { resolveLink } from '../src/core/resolver/resolve-link.js';
import type { ScanResult, VaultFile, WikiLink } from '../src/core/types.js';

// Names with no wiki-link syntax characters and no edge whitespace.
const word = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 _-]{0,10}[A-Za-z0-9]$/);

function link(target: string): WikiLink {
  return {
    raw: `[[${target}]]`,
    target,
    alias: null,
    isEmbed: false,
    line: 1,
    sourceFile: 'a.md',
  };
}

function scanOf(paths: string[]): ScanResult {
  const files: VaultFile[] = paths.map((relativePath) => {
    const base = relativePath.split('/').pop()!;
    return {
      relativePath,
      name: base.replace(/\.md$/, ''),
      absolutePath: `/v/${relativePath}`,
    };
  });
  const scan: ScanResult = {
    files,
    mdFiles: files,
    links: [],
    fileIndex: new Map(),
    nameIndex: new Map(),
    filenameIndex: new Map(),
  };
  for (const f of files) {
    scan.fileIndex.set(f.relativePath, f);
    const names = scan.nameIndex.get(f.name) ?? [];
    names.push(f);
    scan.nameIndex.set(f.name, names);
    const base = f.relativePath.split('/').pop()!;
    scan.filenameIndex.set(base, [...(scan.filenameIndex.get(base) ?? []), f]);
  }
  return scan;
}

describe('parseWikiLinks properties', () => {
  it('never throws, and every raw link is text from the input', () => {
    fc.assert(
      fc.property(fc.string(), (content) => {
        const links = parseWikiLinks(content, 'x.md');
        for (const l of links) {
          expect(content).toContain(l.raw);
          expect(l.line).toBeGreaterThanOrEqual(1);
        }
      }),
    );
  });

  it('round-trips target, alias and embed flag for a generated link', () => {
    fc.assert(
      fc.property(
        word,
        fc.option(word, { nil: null }),
        fc.boolean(),
        (target, alias, embed) => {
          const raw = `${embed ? '!' : ''}[[${target}${alias === null ? '' : '|' + alias}]]`;
          const [only, ...rest] = parseWikiLinks(`text ${raw} more`, 'x.md');
          expect(rest).toHaveLength(0);
          expect(only).toMatchObject({
            raw,
            target,
            alias,
            isEmbed: embed,
            line: 1,
          });
        },
      ),
    );
  });
});

describe('parseWikiLinks line and fence properties', () => {
  it('reports the line number of the line the link is on', () => {
    fc.assert(
      fc.property(fc.nat(20), word, (before, target) => {
        const content = [
          ...Array<string>(before).fill('plain'),
          `[[${target}]]`,
        ].join('\n');
        expect(parseWikiLinks(content, 'x.md')[0]?.line).toBe(before + 1);
      }),
    );
  });

  it('ignores every link inside a fenced block', () => {
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 5 }), (targets) => {
        const body = targets.map((t) => `[[${t}]]`).join('\n');
        expect(parseWikiLinks('```\n' + body + '\n```', 'x.md')).toEqual([]);
      }),
    );
  });
});

describe('groupBy properties', () => {
  it('keeps every item exactly once, under its own key, in input order', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -50, max: 50 })), (items) => {
        const groups = groupBy(items, (n) => n % 5);
        const flat = [...groups.values()].flat();
        expect([...flat].sort((a, b) => a - b)).toEqual(
          [...items].sort((a, b) => a - b),
        );
        for (const [key, list] of groups) {
          expect(list.every((n) => n % 5 === key)).toBe(true);
          expect(list).toEqual(items.filter((n) => n % 5 === key));
        }
      }),
    );
  });
});

describe('toISODateString properties', () => {
  it('always returns YYYY-MM-DD, for years 0000-9999, invalid dates and non-dates', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.date({ min: new Date('0000-01-01'), max: new Date('9999-12-31') }),
          fc.constant(new Date(NaN)),
          fc.anything(),
        ),
        (value) => {
          expect(toISODateString(value)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        },
      ),
    );
  });

  it('matches the UTC calendar day of a valid date', () => {
    fc.assert(
      fc.property(
        fc.date({
          min: new Date('0000-01-01'),
          max: new Date('9999-12-31'),
          noInvalidDate: true,
        }),
        (d) => {
          expect(toISODateString(d)).toBe(d.toISOString().slice(0, 10));
        },
      ),
    );
  });
});

describe('resolveLink properties', () => {
  const folders = fc.array(word, { minLength: 1, maxLength: 3 });
  const paths = fc.uniqueArray(
    fc
      .tuple(folders, word)
      .map(([dirs, name]) => `${dirs.join('/')}/${name}.md`),
    { minLength: 1, maxLength: 8 },
  );

  it('an exact path, with or without .md, resolves to that file', () => {
    fc.assert(
      fc.property(paths, fc.boolean(), (all, dropExt) => {
        const scan = scanOf(all);
        for (const p of all) {
          const r = resolveLink(link(dropExt ? p.slice(0, -3) : p), scan);
          expect(r.status).toBe('resolved');
          expect(r.resolvedTo?.relativePath).toBe(p);
        }
      }),
    );
  });
});

describe('resolveLink name properties', () => {
  const folders = fc.array(word, { minLength: 1, maxLength: 3 });
  const paths = fc.uniqueArray(
    fc
      .tuple(folders, word)
      .map(([dirs, name]) => `${dirs.join('/')}/${name}.md`),
    { minLength: 1, maxLength: 8 },
  );

  it('a bare name is resolved when unique and ambiguous (shortest path first) when shared', () => {
    fc.assert(
      fc.property(paths, (all) => {
        const scan = scanOf(all);
        for (const [name, files] of scan.nameIndex) {
          const r = resolveLink(link(name), scan);
          expect(r.candidates.map((f) => f.relativePath).sort()).toEqual(
            files.map((f) => f.relativePath).sort(),
          );
          if (files.length === 1) {
            expect(r.status).toBe('resolved');
          } else {
            expect(r.status).toBe('ambiguous');
            const lengths = r.candidates.map((f) => f.relativePath.length);
            expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
            expect(r.resolvedTo).toBe(r.candidates[0]);
          }
        }
      }),
    );
  });

  it('a name that no file has is broken and has no candidates', () => {
    fc.assert(
      fc.property(paths, (all) => {
        const scan = scanOf(all);
        const r = resolveLink(link('ZZ-missing-ZZ'), scan);
        expect(r).toMatchObject({
          status: 'broken',
          resolvedTo: null,
          candidates: [],
        });
      }),
    );
  });
});
