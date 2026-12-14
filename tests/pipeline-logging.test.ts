import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runPipeline } from '../src/run-pipeline.js';
import { serializeReportData } from '../src/core/serialization.js';
import type {
  IndexReport,
  LinkResolution,
  ReportData,
  VaultFile,
  WikiLink,
} from '../src/core/types.js';
import { TEST_VAULT } from './test-vault.js';
import { captureStderr, captureStdout } from './output-capture.js';

const FIXTURES = resolve(import.meta.dirname, 'fixtures');
const SCAN_JSON = join(FIXTURES, 'scan.json');
const ANALYSIS_JSON = join(FIXTURES, 'analysis.json');
const NO_CONFIG = join(FIXTURES, 'nonexistent-config.json');

let dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vm-pipe-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  dirs = [];
});

async function readRunLog(dir: string): Promise<string> {
  const names = await readdir(dir, { recursive: true });
  const log = names.find((n) => n.endsWith('.log'));
  return log ? readFile(join(dir, log), 'utf-8') : '';
}

describe('pipeline progress messages', () => {
  it('prints nothing on stderr unless verbose', async () => {
    const out = await tempDir();
    const stderr = captureStderr();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      scanOnly: true,
      output: join(out, 'scan.json'),
    });
    expect(stderr).toEqual([]);
  });

  it('narrates a scan and its output file when verbose', async () => {
    const out = join(await tempDir(), 'scan.json');
    const stderr = captureStderr();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      scanOnly: true,
      verbose: true,
      output: out,
    });
    expect(stderr).toContain(`Vault: ${TEST_VAULT}\n`);
    expect(stderr).toContain('Scanning vault...\n');
    expect(stderr).toContain(`Scan written to: ${out}\n`);
  });

  it('narrates the analysis steps and its output file when verbose', async () => {
    const out = join(await tempDir(), 'analysis.json');
    const stderr = captureStderr();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      analyze: true,
      verbose: true,
      output: out,
    });
    expect(stderr).toContain('Resolving links...\n');
    expect(stderr).toContain('Checking indexes...\n');
    expect(stderr).toContain(`Analysis written to: ${out}\n`);
    expect(stderr).not.toContain('Getting AI suggestions...\n');
  });
});

describe('pipeline progress messages from saved input', () => {
  it('says it loaded the scan from --input', async () => {
    const out = join(await tempDir(), 'analysis.json');
    const stderr = captureStderr();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      analyze: true,
      input: SCAN_JSON,
      verbose: true,
      output: out,
    });
    expect(stderr).toContain(`Loaded scan from ${SCAN_JSON}\n`);
    expect(stderr).not.toContain('Scanning vault...\n');
  });

  it('says it loaded the analysis and where the report went', async () => {
    const vault = await tempDir();
    const stderr = captureStderr();
    const stdout = captureStdout();
    await runPipeline({
      vault,
      configPath: NO_CONFIG,
      report: true,
      input: ANALYSIS_JSON,
      verbose: true,
    });
    const reportPath = stdout[0].replace(/^Report: /, '').trim();
    expect(stderr).toContain(`Loaded analysis from ${ANALYSIS_JSON}\n`);
    expect(stderr).toContain(`Report written to: ${reportPath}\n`);
  });
});

describe('pipeline output and vault path', () => {
  it('trims spaces around --vault', async () => {
    const out = join(await tempDir(), 'scan.json');
    const stderr = captureStderr();
    await runPipeline({
      vault: `  ${TEST_VAULT}  `,
      configPath: NO_CONFIG,
      scanOnly: true,
      verbose: true,
      output: out,
    });
    expect(stderr).toContain(`Vault: ${TEST_VAULT}\n`);
  });

  it('prints the analysis JSON for --json as one line ending in a newline', async () => {
    const stdout = captureStdout();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      report: true,
      input: ANALYSIS_JSON,
      json: true,
    });
    const raw = JSON.parse(await readFile(ANALYSIS_JSON, 'utf-8'));
    expect(stdout).toEqual([JSON.stringify(raw, null, 2) + '\n']);
  });
});

describe('pipeline run log', () => {
  it('writes to the log folder given in --log-dir, with spaces trimmed', async () => {
    const logDir = await tempDir();
    captureStdout();
    await runPipeline({
      vault: TEST_VAULT,
      configPath: NO_CONFIG,
      scanOnly: true,
      output: join(await tempDir(), 's.json'),
      logDir: `  ${logDir}  `,
    });
    const log = await readRunLog(logDir);
    expect(log).toContain('Run start (vault: ');
    expect(log).toContain('Scanning vault...\n');
    expect(log).toContain('Run finished (exitCode=0)');
  });

  it('uses logDir from the config file when --log-dir is absent', async () => {
    const logDir = await tempDir();
    const configPath = join(await tempDir(), 'config.json');
    await writeFile(configPath, JSON.stringify({ logDir }));
    await runPipeline({
      vault: TEST_VAULT,
      configPath,
      scanOnly: true,
      output: join(await tempDir(), 's.json'),
    });
    expect(await readRunLog(logDir)).toContain('Run finished (exitCode=0)');
  });

  it('starts no log for a blank log folder', async () => {
    const configPath = join(await tempDir(), 'config.json');
    await writeFile(configPath, JSON.stringify({ logDir: '   ' }));
    const cwdBefore = await readdir(process.cwd());
    await runPipeline({
      vault: TEST_VAULT,
      configPath,
      scanOnly: true,
      logDir: '   ',
      output: join(await tempDir(), 's.json'),
    });
    expect(await readdir(process.cwd())).toEqual(cwdBefore);
  });
});

describe('pipeline run log on failure', () => {
  it('logs the error and exit code 2 when a phase fails, then rethrows', async () => {
    const logDir = await tempDir();
    await expect(
      runPipeline({
        vault: TEST_VAULT,
        configPath: NO_CONFIG,
        analyze: true,
        input: join(logDir, 'missing-scan.json'),
        logDir,
      }),
    ).rejects.toThrow(/ENOENT/);
    const log = await readRunLog(logDir);
    expect(log).toMatch(/Error: ENOENT/);
    expect(log).toContain('Run finished (exitCode=2)');
  });

  it('rethrows a failure without a log folder', async () => {
    await expect(
      runPipeline({
        vault: TEST_VAULT,
        configPath: NO_CONFIG,
        analyze: true,
        input: '/no/such/scan.json',
      }),
    ).rejects.toThrow(/ENOENT/);
  });
});

const link = (target: string): WikiLink => ({
  raw: `[[${target}]]`,
  target,
  alias: null,
  isEmbed: false,
  line: 1,
  sourceFile: 'a.md',
});
const file = (p: string): VaultFile => ({
  relativePath: p,
  name: p,
  absolutePath: `/v/${p}`,
});
const resolution = (status: 'broken' | 'ambiguous'): LinkResolution => ({
  link: link('X'),
  status,
  resolvedTo: null,
  candidates: [],
});
const staleIndex: IndexReport = {
  indexFile: file('Index.md'),
  missingLinks: [file('New.md')],
  staleLinks: [],
};
const cleanIndex: IndexReport = {
  indexFile: file('Index.md'),
  missingLinks: [],
  staleLinks: [],
};

describe('pipeline exit code from the analysis', () => {
  async function exitCodeFor(overrides: Partial<ReportData>): Promise<number> {
    const dir = await tempDir();
    const input = join(dir, 'analysis.json');
    const data: ReportData = {
      timestamp: new Date('2026-02-08T14:30:00Z'),
      totalFiles: 1,
      totalLinks: 1,
      brokenLinks: [],
      ambiguousLinks: [],
      indexReports: [],
      aiSuggestions: [],
      ...overrides,
    };
    await writeFile(input, serializeReportData(data));
    captureStdout();
    return runPipeline({
      vault: dir,
      configPath: NO_CONFIG,
      report: true,
      input,
      dryRun: true,
    });
  }

  it('is 0 when nothing needs fixing', async () => {
    expect(await exitCodeFor({ indexReports: [cleanIndex] })).toBe(0);
  });

  it('is 1 for a broken link alone', async () => {
    expect(await exitCodeFor({ brokenLinks: [resolution('broken')] })).toBe(1);
  });

  it('is 1 for an ambiguous link alone', async () => {
    expect(
      await exitCodeFor({ ambiguousLinks: [resolution('ambiguous')] }),
    ).toBe(1);
  });

  it('is 1 for a stale index alone', async () => {
    expect(await exitCodeFor({ indexReports: [cleanIndex, staleIndex] })).toBe(
      1,
    );
  });
});
