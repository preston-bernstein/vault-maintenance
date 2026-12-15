/**
 * Load config from a JSON file. Falls back to defaults when the file is missing or invalid.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Config } from '../core/types.js';
import { formatError } from '../core/formatting/format.js';
import { DEFAULTS, mergeConfig } from '../core/config-merge.js';

export async function loadConfig(configPath?: string): Promise<Config> {
  const path =
    configPath ??
    resolve(
      import.meta.dirname,
      '..',
      '..',
      'config',
      'vault-maintenance.config.json',
    );

  try {
    const raw = await readFile(path, 'utf-8');
    const parsed = JSON.parse(raw);
    return mergeConfig(parsed);
  } catch (err) {
    const isMissingFile =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as NodeJS.ErrnoException).code === 'ENOENT';
    if (!isMissingFile) {
      process.stderr.write(
        `Warning: failed to load config (${formatError(err)}), using defaults\n`,
      );
    }
    return { ...DEFAULTS };
  }
}
