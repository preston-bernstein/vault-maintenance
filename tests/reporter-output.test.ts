import { describe, it, expect } from 'vitest';
import { generateReport } from '../src/core/reporter.js';
import type {
  IndexReport,
  LinkResolution,
  ReportData,
  VaultFile,
  WikiLink,
} from '../src/core/types.js';

const link = (target: string, sourceFile: string, line: number): WikiLink => ({
  raw: `[[${target}]]`,
  target,
  alias: null,
  isEmbed: false,
  line,
  sourceFile,
});

const vaultFile = (relativePath: string, name: string): VaultFile => ({
  relativePath,
  name,
  absolutePath: `/v/${relativePath}`,
});

const BROKEN: LinkResolution = {
  link: link('Gone', 'A/Source.md', 7),
  status: 'broken',
  resolvedTo: null,
  candidates: [],
};

const AMBIGUOUS: LinkResolution = {
  link: link('Dup', 'B/Other.md', 2),
  status: 'ambiguous',
  resolvedTo: null,
  candidates: [vaultFile('X/Dup.md', 'Dup'), vaultFile('Y/Dup.md', 'Dup')],
};

const STALE_INDEX: IndexReport = {
  indexFile: vaultFile('F/Index.md', 'Index'),
  missingLinks: [vaultFile('F/New.md', 'New')],
  staleLinks: [link('Old', 'F/Index.md', 3)],
};

const CLEAN_INDEX: IndexReport = {
  indexFile: vaultFile('G/Index.md', 'Index'),
  missingLinks: [],
  staleLinks: [],
};

const base: ReportData = {
  timestamp: new Date('2026-02-08T14:30:00'),
  totalFiles: 10,
  totalLinks: 20,
  brokenLinks: [],
  ambiguousLinks: [],
  indexReports: [],
  aiSuggestions: [],
};

const EMPTY_REPORT = [
  '# Vault maintenance report',
  '',
  '## 🗓️ 2026-02-08 14:30',
  '',
  'Scanned 10 files. Found 20 links.',
  '',
  '---',
  '',
  '## 🔗 Broken links (0)',
  '',
  'None found.',
  '',
  '---',
  '',
  '## 🔀 Ambiguous links (0)',
  '',
  'None found.',
  '',
  '---',
  '',
  '## 📘 Stale indexes (0)',
  '',
  'All indexes are up to date.',
  '---',
  '',
  '## ✅ Summary',
  '',
  '| Metric | Count |',
  '|--------|-------|',
  '| Total files | 10 |',
  '| Total links | 20 |',
  '| Broken links | 0 |',
  '| Ambiguous links | 0 |',
  '| Stale indexes | 0 |',
  '',
].join('\n');

const FULL_REPORT = [
  '# Vault maintenance report',
  '',
  '## 🗓️ 2026-02-08 14:30',
  '',
  'Scanned 10 files. Found 20 links.',
  '',
  '---',
  '',
  '## 🔗 Broken links (1)',
  '',
  '| Source | Broken link | Line |',
  '|--------|-------------|------|',
  '| [[A/Source]] | `[[Gone]]` | 7 |',
  '',
  '### 🧠 AI suggestions',
  '',
  '| Broken link | Suggested target | Confidence |',
  '|-------------|-----------------|------------|',
  '| `[[Gone]]` | [[A/Real]] | 0.50 |',
  '',
  '---',
  '',
  '## 🔀 Ambiguous links (1)',
  '',
  '| Source | Link | Possible targets |',
  '|--------|------|-----------------|',
  '| [[B/Other]] | `[[Dup]]` | X/Dup, Y/Dup |',
  '',
  '---',
  '',
  '## 📘 Stale indexes (1)',
  '',
  '### F/Index.md',
  'Missing links to:',
  '- [ ] `New` (exists in folder, not linked)',
  'Stale links:',
  '- [ ] `[[Old]]` (linked but file does not exist)',
  '',
  '---',
  '',
  '## ✅ Summary',
  '',
  '| Metric | Count |',
  '|--------|-------|',
  '| Total files | 10 |',
  '| Total links | 20 |',
  '| Broken links | 1 |',
  '| Ambiguous links | 1 |',
  '| Stale indexes | 1 |',
  '',
].join('\n');

const FULL_DATA: ReportData = {
  ...base,
  brokenLinks: [BROKEN],
  ambiguousLinks: [AMBIGUOUS],
  indexReports: [CLEAN_INDEX, STALE_INDEX],
  aiSuggestions: [
    {
      brokenLink: BROKEN.link,
      suggestedTarget: 'A/Real.md',
      confidence: 0.5,
      reasoning: 'close',
    },
  ],
};

describe('generateReport exact output', () => {
  it('writes every section, in order, for an empty vault report', () => {
    expect(generateReport(base)).toBe(EMPTY_REPORT);
  });

  it('writes every section with content', () => {
    expect(generateReport(FULL_DATA)).toBe(FULL_REPORT);
  });
});

describe('generateReport details', () => {
  it('does not count an index with nothing to fix as stale', () => {
    const report = generateReport({ ...base, indexReports: [CLEAN_INDEX] });
    expect(report).toContain('## 📘 Stale indexes (0)');
    expect(report).not.toContain('G/Index.md');
    expect(report).toContain('| Stale indexes | 0 |');
  });

  it('shows the time on a 24-hour clock', () => {
    const afternoon = generateReport({
      ...base,
      timestamp: new Date('2026-02-08T15:05:00'),
    });
    expect(afternoon).toContain('## 🗓️ 2026-02-08 15:05');
    const morning = generateReport({
      ...base,
      timestamp: new Date('2026-02-08T09:07:00'),
    });
    expect(morning).toContain('## 🗓️ 2026-02-08 09:07');
  });
});
