import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const mocks = vi.hoisted(() => ({
  loadConfig: vi.fn(),
  suggestFixes: vi.fn(),
}));

vi.mock('../src/adapters/config.js', () => ({ loadConfig: mocks.loadConfig }));
vi.mock('../src/adapters/ai-suggester.js', () => ({
  suggestFixes: mocks.suggestFixes,
}));

import { runPipeline } from '../src/run-pipeline.js';
import type { Config } from '../src/core/types.js';
import { TEST_VAULT } from './test-vault.js';
import { captureStderr, captureStdout } from './output-capture.js';

function configFor(vaultPath: string, ai: Partial<Config['ai']> = {}): Config {
  return {
    vaultPath,
    excludePatterns: ['.obsidian/**'],
    reportFolder: 'Reports',
    indexCheckDepth: 2,
    ai: {
      enabled: false,
      provider: 'claude',
      model: 'm',
      maxSuggestions: 10,
      ...ai,
    },
  };
}

let out: string;

beforeEach(async () => {
  out = await mkdtemp(join(tmpdir(), 'vm-over-'));
  mocks.suggestFixes.mockReset().mockResolvedValue([]);
  captureStdout();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(out, { recursive: true, force: true });
});

/** Runs the analyze phase on the real test vault, which has broken links. */
async function analyze(config: Config, extra: Record<string, unknown> = {}) {
  mocks.loadConfig.mockResolvedValue(config);
  return runPipeline({
    analyze: true,
    scanOnly: true,
    output: join(out, 'a.json'),
    ...extra,
  });
}

describe('pipeline vault path', () => {
  it('fails when the configured vault path is blank', async () => {
    mocks.loadConfig.mockResolvedValue(configFor('   '));
    await expect(runPipeline({ scanOnly: true })).rejects.toThrow(
      'Vault path is required',
    );
  });

  it('fails the same way when there is no vault path at all', async () => {
    mocks.loadConfig.mockResolvedValue(
      configFor(undefined as unknown as string),
    );
    await expect(runPipeline({ scanOnly: true })).rejects.toThrow(
      'Vault path is required',
    );
  });

  it('falls back to the configured path when --vault is blank', async () => {
    const stderr = captureStderr();
    mocks.loadConfig.mockResolvedValue(configFor(TEST_VAULT));
    await runPipeline({
      vault: '   ',
      scanOnly: true,
      verbose: true,
      output: join(out, 's.json'),
    });
    expect(stderr).toContain(`Vault: ${TEST_VAULT}\n`);
  });

  it('trims the configured path', async () => {
    const stderr = captureStderr();
    mocks.loadConfig.mockResolvedValue(configFor(`  ${TEST_VAULT}\t`));
    await runPipeline({
      scanOnly: true,
      verbose: true,
      output: join(out, 's.json'),
    });
    expect(stderr).toContain(`Vault: ${TEST_VAULT}\n`);
  });
});

describe('pipeline AI step', () => {
  it('asks for suggestions when AI is on and a link is broken', async () => {
    const stderr = captureStderr();
    await analyze(configFor(TEST_VAULT, { enabled: true }), { verbose: true });
    expect(mocks.suggestFixes).toHaveBeenCalledTimes(1);
    const [broken, , aiConfig, verbose] = mocks.suggestFixes.mock.calls[0];
    expect(broken.length).toBeGreaterThan(0);
    expect(aiConfig.enabled).toBe(true);
    expect(verbose).toBe(true);
    expect(stderr).toContain('Getting AI suggestions...\n');
  });

  it('does not ask when AI is off', async () => {
    await analyze(configFor(TEST_VAULT, { enabled: false }));
    expect(mocks.suggestFixes).not.toHaveBeenCalled();
  });

  it('does not ask when AI is on but no link is broken', async () => {
    const vault = await mkdtemp(join(tmpdir(), 'vm-clean-'));
    try {
      await writeFile(join(vault, 'a.md'), 'no links here');
      await analyze(configFor(vault, { enabled: true }));
      expect(mocks.suggestFixes).not.toHaveBeenCalled();
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  });
});

describe('pipeline AI step flags', () => {
  it('turns AI on with --ai and off with --no-ai', async () => {
    await analyze(configFor(TEST_VAULT, { enabled: false }), { ai: true });
    expect(mocks.suggestFixes.mock.calls[0][2].enabled).toBe(true);

    mocks.suggestFixes.mockClear();
    await analyze(configFor(TEST_VAULT, { enabled: true }), { ai: false });
    expect(mocks.suggestFixes).not.toHaveBeenCalled();
  });

  it('takes the provider from --provider when it is claude or openai', async () => {
    await analyze(configFor(TEST_VAULT, { enabled: true }), {
      provider: 'openai',
    });
    expect(mocks.suggestFixes.mock.calls[0][2].provider).toBe('openai');

    mocks.suggestFixes.mockClear();
    await analyze(
      configFor(TEST_VAULT, { enabled: true, provider: 'openai' }),
      {
        provider: 'claude',
      },
    );
    expect(mocks.suggestFixes.mock.calls[0][2].provider).toBe('claude');
  });
});

describe('pipeline AI step results', () => {
  it('ignores a --provider it does not know', async () => {
    await analyze(
      configFor(TEST_VAULT, { enabled: true, provider: 'openai' }),
      {
        provider: 'bogus',
      },
    );
    expect(mocks.suggestFixes.mock.calls[0][2].provider).toBe('openai');
  });

  it('puts the suggestions it gets into the analysis', async () => {
    const suggestion = {
      brokenLink: {
        raw: '[[x]]',
        target: 'x',
        alias: null,
        isEmbed: false,
        line: 1,
        sourceFile: 'a.md',
      },
      suggestedTarget: 'y.md',
      confidence: 0.9,
      reasoning: 'r',
    };
    mocks.suggestFixes.mockResolvedValue([suggestion]);
    const stdout = vi.mocked(process.stdout.write);
    stdout.mockClear();
    mocks.loadConfig.mockResolvedValue(
      configFor(TEST_VAULT, { enabled: true }),
    );
    await runPipeline({ analyze: true, scanOnly: true });
    const json = JSON.parse(String(stdout.mock.calls[0][0]));
    expect(json.aiSuggestions).toEqual([suggestion]);
  });
});
