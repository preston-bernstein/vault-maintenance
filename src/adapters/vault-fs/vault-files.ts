/**
 * Vault files on disk: directory walk and safe read. Path and exclude-pattern
 * helpers live in core/vault-paths.ts, since they touch no filesystem.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Recursively list all files in a directory.
 * Returns absolute paths.
 */
export async function walkDir(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.isFile()) {
      files.push(join(entry.parentPath ?? dir, entry.name));
    }
  }

  return files;
}

/** Read file UTF-8; returns null on any error (permission, ENOENT, etc.). */
export async function readFileContentSafe(
  path: string,
): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8');
  } catch {
    return null;
  }
}
