import { describe, it, expect, vi } from 'vitest';
import {
  buildSuggestionPrompt,
  parseSuggestions,
} from '../src/core/ai-suggestions.js';
import type {
  LinkResolution,
  ScanResult,
  VaultFile,
} from '../src/core/types.js';

const vaultFile = (relativePath: string): VaultFile => ({
  relativePath,
  name: relativePath,
  absolutePath: `/v/${relativePath}`,
});

const broken = (
  target: string,
  sourceFile: string,
  line: number,
): LinkResolution => ({
  link: {
    raw: `[[${target}]]`,
    target,
    alias: null,
    isEmbed: false,
    line,
    sourceFile,
  },
  status: 'broken',
  resolvedTo: null,
  candidates: [],
});

const scan = {
  mdFiles: [vaultFile('A/One.md'), vaultFile('B/Two.md'), vaultFile('Three')],
} as unknown as ScanResult;

const promptLinks = [
  broken('Uno', 'A/One.md', 3),
  broken('Dos', 'B/Two.md', 9),
  broken('Tres', 'C.md', 1),
];

describe('buildSuggestionPrompt', () => {
  it('lists the broken links, then the vault files without .md', () => {
    const prompt = buildSuggestionPrompt(promptLinks, scan, 10);
    expect(prompt).toContain(
      'Broken links:\n' +
        '- "Uno" in file "A/One.md" (line 3)\n' +
        '- "Dos" in file "B/Two.md" (line 9)\n' +
        '- "Tres" in file "C.md" (line 1)\n' +
        '\n' +
        'All files in vault:\n' +
        'A/One\nB/Two\nThree\n' +
        '\n' +
        'Respond with valid JSON only.',
    );
  });

  it('keeps no placeholder text', () => {
    expect(buildSuggestionPrompt(promptLinks, scan, 10)).not.toContain('{{');
  });

  it('states the task and the confidence floor', () => {
    const prompt = buildSuggestionPrompt(promptLinks, scan, 10);
    expect(
      prompt.startsWith(
        'You are analyzing an Obsidian vault. The following wiki-links are broken (the target file does not exist).',
      ),
    ).toBe(true);
    expect(prompt).toContain('"brokenTarget": "the broken link target"');
    expect(
      prompt.endsWith('Only suggest matches with confidence >= 0.5.'),
    ).toBe(true);
  });
});

describe('buildSuggestionPrompt limits', () => {
  it('lists only the first maxSuggestions broken links', () => {
    const prompt = buildSuggestionPrompt(promptLinks, scan, 2);
    expect(prompt).toContain('"Uno"');
    expect(prompt).toContain('"Dos"');
    expect(prompt).not.toContain('"Tres"');
  });

  it('inserts text that holds replacement patterns as is', () => {
    const prompt = buildSuggestionPrompt([broken('a$&b', 'x.md', 1)], scan, 1);
    expect(prompt).toContain('- "a$&b" in file "x.md" (line 1)');
  });
});

const links = [broken('Gone', 'a.md', 1), broken('Away', 'b.md', 2)];
const good = {
  brokenTarget: 'Gone',
  suggestedTarget: 'Here.md',
  confidence: 0.9,
  reasoning: 'typo',
};

function parse(items: unknown[]) {
  const onFailure = vi.fn();
  const result = parseSuggestions(JSON.stringify(items), links, onFailure);
  return { result, onFailure };
}

describe('parseSuggestions', () => {
  it('maps a valid entry to a suggestion on the broken link', () => {
    const { result, onFailure } = parse([good]);
    expect(result).toEqual([
      {
        brokenLink: links[0].link,
        suggestedTarget: 'Here.md',
        confidence: 0.9,
        reasoning: 'typo',
      },
    ]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('finds the array inside surrounding text', () => {
    const text = `Sure! ${JSON.stringify([good])} Hope that helps.`;
    expect(parseSuggestions(text, links, vi.fn())).toHaveLength(1);
  });

  it('returns nothing, without a failure, when the reply has no array', () => {
    const onFailure = vi.fn();
    expect(parseSuggestions('no list here', links, onFailure)).toEqual([]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('keeps a suggestion at exactly the minimum confidence', () => {
    expect(parse([{ ...good, confidence: 0.5 }]).result).toHaveLength(1);
  });

  it('drops a suggestion under the minimum confidence', () => {
    expect(parse([{ ...good, confidence: 0.49 }]).result).toEqual([]);
  });

  it('drops a suggestion for a link that is not broken', () => {
    expect(parse([{ ...good, brokenTarget: 'Other' }]).result).toEqual([]);
  });
});

describe('parseSuggestions invalid entries', () => {
  it.each([
    ['brokenTarget is not a string', { ...good, brokenTarget: 5 }],
    ['suggestedTarget is not a string', { ...good, suggestedTarget: 5 }],
    ['confidence is a string', { ...good, confidence: '0.9' }],
    ['confidence is not finite', { ...good, confidence: 1e999 }],
    ['reasoning is not a string', { ...good, reasoning: 5 }],
    ['brokenTarget is missing', { ...good, brokenTarget: undefined }],
    ['suggestedTarget is missing', { ...good, suggestedTarget: undefined }],
    ['confidence is missing', { ...good, confidence: undefined }],
    ['reasoning is missing', { ...good, reasoning: undefined }],
    ['the entry is an empty object', {}],
  ])('skips an entry when %s and keeps the valid one', (_name, bad) => {
    const { result, onFailure } = parse([bad, good]);
    expect(result).toHaveLength(1);
    expect(result[0].suggestedTarget).toBe('Here.md');
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('parseSuggestions odd entries', () => {
  it('skips entries that are null or not objects, without a failure', () => {
    const { result, onFailure } = parse([null, 7, 'text', good]);
    expect(result).toHaveLength(1);
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('parseSuggestions failures', () => {
  it('reports a reply that holds brackets but is not JSON, and returns nothing', () => {
    const onFailure = vi.fn();
    expect(parseSuggestions('[oops]', links, onFailure)).toEqual([]);
    expect(onFailure).toHaveBeenCalledTimes(1);
    const message = onFailure.mock.calls[0][0] as string;
    expect(
      message.startsWith(
        'AI suggestions failed: could not parse AI response as JSON: ',
      ),
    ).toBe(true);
    expect(message.endsWith('\n')).toBe(true);
    expect(message.length).toBeGreaterThan(70);
  });
});
