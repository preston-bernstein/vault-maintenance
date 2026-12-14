import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { endLogFile, startLogFile } from '../src/adapters/logging/logger.js';

/** Collects what the code writes to stderr until vi.restoreAllMocks(). */
export function captureStderr(): string[] {
  const written: string[] = [];
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    written.push(String(chunk));
    return true;
  });
  return written;
}

/** Collects what the code writes to stdout until vi.restoreAllMocks(). */
export function captureStdout(): string[] {
  const written: string[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    written.push(String(chunk));
    return true;
  });
  return written;
}

/**
 * Runs `body` with the run log on, then returns the log text. The log lives in
 * a temp folder that is removed afterward.
 */
export async function withRunLog(body: () => Promise<void>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vm-log-'));
  try {
    await startLogFile(dir, '/vault');
    try {
      await body();
    } finally {
      await endLogFile(0);
    }
    const names = await readdir(dir, { recursive: true });
    const log = names.find((n) => n.endsWith('.log'));
    return log ? await readFile(join(dir, log), 'utf-8') : '';
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
