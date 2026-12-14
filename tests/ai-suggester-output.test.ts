import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseSuggestions,
  suggestFixes,
} from '../src/adapters/ai-suggester.js';
import type { LinkResolution } from '../src/core/types.js';
import { defaultAIConfig, emptyScanResult } from './test-vault.js';
import { captureStderr, withRunLog } from './output-capture.js';

const broken = (target: string): LinkResolution => ({
  link: {
    raw: `[[${target}]]`,
    target,
    alias: null,
    isEmbed: false,
    line: 1,
    sourceFile: 'a.md',
  },
  status: 'broken',
  resolvedTo: null,
  candidates: [],
});

const openaiConfig = {
  ...defaultAIConfig(),
  provider: 'openai' as const,
  model: 'gpt-4o-mini',
};

let savedKey: string | undefined;
let savedAnthropic: string | undefined;

beforeEach(() => {
  savedKey = process.env.OPENAI_API_KEY;
  savedAnthropic = process.env.ANTHROPIC_API_KEY;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = savedKey;
  if (savedAnthropic === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedAnthropic;
});

describe('suggestFixes without an API key', () => {
  it('says so on stderr, naming the variable', async () => {
    delete process.env.OPENAI_API_KEY;
    const stderr = captureStderr();
    expect(
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig),
    ).toEqual([]);
    expect(stderr).toEqual([
      'AI suggestions skipped: OPENAI_API_KEY not set\n',
    ]);
  });

  it('also writes the message to the run log when logging', async () => {
    delete process.env.OPENAI_API_KEY;
    captureStderr();
    const log = await withRunLog(async () => {
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig);
    });
    expect(log).toContain('AI suggestions skipped: OPENAI_API_KEY not set\n');
  });
});

describe('suggestFixes with a key', () => {
  it('does not call the provider when there is nothing broken', async () => {
    process.env.OPENAI_API_KEY = 'k';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await suggestFixes([], emptyScanResult(), openaiConfig)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prints a provider failure on stderr and returns nothing', async () => {
    process.env.OPENAI_API_KEY = 'k';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('overloaded'),
      }),
    );
    const stderr = captureStderr();
    expect(
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig),
    ).toEqual([]);
    expect(stderr).toEqual([
      'AI suggestions failed: OpenAI API 500: overloaded\n',
    ]);
  });

  it('also writes a provider failure to the run log', async () => {
    process.env.OPENAI_API_KEY = 'k';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: () => Promise.resolve('slow down'),
      }),
    );
    captureStderr();
    const log = await withRunLog(async () => {
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig);
    });
    expect(log).toContain('AI suggestions failed: OpenAI API 429: slow down\n');
  });
});

describe('suggestFixes with an unparseable reply', () => {
  it('is quiet about an unparseable reply unless verbose', async () => {
    process.env.OPENAI_API_KEY = 'k';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ choices: [{ message: { content: '[oops]' } }] }),
      }),
    );
    const stderr = captureStderr();
    expect(
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig),
    ).toEqual([]);
    expect(stderr).toEqual([]);
    expect(
      await suggestFixes([broken('X')], emptyScanResult(), openaiConfig, true),
    ).toEqual([]);
    expect(stderr).toHaveLength(1);
    expect(stderr[0]).toMatch(
      /^AI suggestions failed: could not parse AI response as JSON: .+\n$/,
    );
  });
});

describe('parseSuggestions logging', () => {
  it('stays quiet about a parse failure by default', () => {
    const stderr = captureStderr();
    expect(parseSuggestions('[oops]', [broken('X')])).toEqual([]);
    expect(stderr).toEqual([]);
  });

  it('prints the parse failure on stderr when verbose', () => {
    const stderr = captureStderr();
    expect(parseSuggestions('[oops]', [broken('X')], true)).toEqual([]);
    expect(stderr).toHaveLength(1);
    expect(stderr[0]).toContain('could not parse AI response as JSON');
  });
});
