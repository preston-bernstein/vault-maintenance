import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureStderr, captureStdout } from './output-capture.js';

const runPipeline = vi.hoisted(() => vi.fn());

vi.mock('../src/run-pipeline.js', () => ({ runPipeline }));

const originalArgv = process.argv;
let exit: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetModules();
  runPipeline.mockReset().mockResolvedValue(0);
  exit = vi
    .spyOn(process, 'exit')
    .mockImplementation((() => undefined) as never);
});

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
});

/** Loads the CLI as if `vault-maintenance <args>` was typed, and waits for its exit call. */
async function runCli(...args: string[]): Promise<void> {
  process.argv = ['node', 'some-script.js', ...args];
  await import('../src/cli.js');
  await vi.waitFor(() => expect(exit).toHaveBeenCalled());
}

describe('cli options', () => {
  it('passes no options as a plain run', async () => {
    await runCli();
    expect(runPipeline).toHaveBeenCalledTimes(1);
    expect(runPipeline.mock.calls[0][0]).toEqual({
      scanOnly: false,
      configPath: undefined,
    });
    expect(exit).toHaveBeenCalledWith(0);
  });
});

describe('cli options, all at once', () => {
  it('passes every option through under its pipeline name', async () => {
    await runCli(
      '--vault',
      '/v',
      '--config',
      '/c.json',
      '--ai',
      '--provider',
      'openai',
      '--dry-run',
      '--json',
      '--verbose',
      '--scan-only',
      '--analyze',
      '--report',
      '--input',
      'in.json',
      '--output',
      'out.json',
      '--log-dir',
      '/logs',
    );
    expect(runPipeline.mock.calls[0][0]).toEqual({
      vault: '/v',
      config: '/c.json',
      configPath: '/c.json',
      ai: true,
      provider: 'openai',
      dryRun: true,
      json: true,
      verbose: true,
      scanOnly: true,
      analyze: true,
      report: true,
      input: 'in.json',
      output: 'out.json',
      logDir: '/logs',
    });
  });
});

describe('cli option aliases', () => {
  it('reads --scan as --scan-only', async () => {
    await runCli('--scan');
    expect(runPipeline.mock.calls[0][0].scanOnly).toBe(true);
  });

  it('reads --no-ai as AI off', async () => {
    await runCli('--no-ai');
    expect(runPipeline.mock.calls[0][0].ai).toBe(false);
  });

  it('leaves AI unset when neither --ai nor --no-ai is given', async () => {
    await runCli('--verbose');
    expect(runPipeline.mock.calls[0][0].ai).toBeUndefined();
  });
});

describe('cli exit codes', () => {
  it.each([0, 1])('exits with the pipeline code %i', async (code) => {
    runPipeline.mockResolvedValue(code);
    await runCli();
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(code);
  });

  it('exits 2 with the message when the pipeline fails', async () => {
    runPipeline.mockRejectedValue(new Error('boom'));
    const stderr = captureStderr();
    await runCli();
    expect(stderr).toEqual(['Error: boom\n']);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(2);
  });
});

describe('cli failures', () => {
  it('exits 2 for a failure that is not an Error', async () => {
    runPipeline.mockRejectedValue('plain text');
    const stderr = captureStderr();
    await runCli();
    expect(stderr).toEqual(['Error: plain text\n']);
  });

  it('refuses --apply without running the pipeline', async () => {
    exit.mockImplementationOnce((() => {
      throw new Error('exit called');
    }) as never);
    const stderr = captureStderr();
    await runCli('--apply');
    expect(stderr[0]).toBe('Error: --apply is not yet implemented\n');
    expect(exit.mock.calls[0]).toEqual([2]);
    expect(runPipeline).not.toHaveBeenCalled();
  });

  it('logs the failure and the exit code when a run log is open', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vm-cli-'));
    try {
      const logger = await import('../src/adapters/logging/logger.js');
      await logger.startLogFile(dir, '/vault');
      runPipeline.mockRejectedValue(new Error('kaput'));
      captureStderr();
      await runCli();
      await vi.waitFor(async () => {
        const names = await readdir(dir, { recursive: true });
        const file = names.find((n) => n.endsWith('.log'));
        const text = file ? await readFile(join(dir, file), 'utf-8') : '';
        expect(text).toContain('Error: kaput\n');
        expect(text).toContain('Run finished (exitCode=2)');
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('cli help', () => {
  it('names the program and describes every option', async () => {
    const stdout = captureStdout();
    captureStderr(); // commander keeps parsing after the mocked exit
    await runCli('--help');
    expect(stdout.join('')).toBe(
      [
        'Usage: vault-maintenance [options]',
        '',
        'Obsidian vault maintenance agent',
        '',
        'Options:',
        '  --vault <path>     Override vault path',
        '  --config <path>    Config file path',
        '  --ai               Enable AI suggestions',
        '  --no-ai            Disable AI suggestions',
        '  --provider <name>  AI provider: claude or openai (default: claude)',
        '  --dry-run          Print report to stdout, write nothing',
        '  --json             Raw JSON output for scripting',
        '  --verbose          Progress output to stderr',
        '  --scan-only        Include read phase (scan vault). Can be stacked with',
        '                     --analyze and/or --report',
        '  --scan             Same as --scan-only (include read phase)',
        '  --analyze          Include analyze phase (resolve links, check indexes,',
        '                     optional AI)',
        '  --report           Include report phase (generate and write report)',
        '  --input <file>     Path to prior phase output (scan JSON for analyze, analysis',
        '                     JSON for report)',
        '  --output <file>    Write phase output here (when last phase is scan or',
        '                     analyze) instead of stdout',
        '  --log-dir <path>   Append run logs to path/YYYY/MM/YYYY-MM-DD.log (overrides',
        '                     config)',
        '  --apply            Enact phase: apply changes to vault (not yet implemented)',
        '  -h, --help         display help for command',
        '',
      ].join('\n'),
    );
  });
});
