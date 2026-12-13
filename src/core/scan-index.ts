/**
 * Scan indexes: path, name and filename lookups built from a list of file paths,
 * and markdown-file helpers over a scan result. No file reads.
 */

import { basename, extname } from 'node:path';
import type { ScanResult, VaultFile } from './types.js';
import { pushToMapList } from './collections/map-lists.js';
import {
  matchesExclude,
  toRelativePath,
  isMarkdownFile,
} from './vault-paths.js';

export interface FileIndexes {
  files: VaultFile[];
  mdFiles: VaultFile[];
  fileIndex: Map<string, VaultFile>;
  nameIndex: Map<string, VaultFile[]>;
  filenameIndex: Map<string, VaultFile[]>;
}

export function indexFiles(
  allPaths: string[],
  vaultPath: string,
  excludePatterns: string[],
): FileIndexes {
  const indexes: FileIndexes = {
    files: [],
    mdFiles: [],
    fileIndex: new Map(),
    nameIndex: new Map(),
    filenameIndex: new Map(),
  };

  for (const absolutePath of allPaths) {
    const relativePath = toRelativePath(absolutePath, vaultPath);
    if (matchesExclude(relativePath, excludePatterns)) continue;

    const name = basename(relativePath, extname(relativePath));
    const file: VaultFile = { relativePath, name, absolutePath };
    indexes.files.push(file);
    if (isMarkdownFile(relativePath)) indexes.mdFiles.push(file);
    indexes.fileIndex.set(relativePath, file);
    pushToMapList(indexes.nameIndex, name, file);
    pushToMapList(indexes.filenameIndex, basename(relativePath), file);
  }

  return indexes;
}

/** All markdown files from a scan result. Uses precomputed mdFiles when present. */
export function getMarkdownFiles(scan: ScanResult): VaultFile[] {
  return (
    scan.mdFiles ?? scan.files.filter((f) => isMarkdownFile(f.relativePath))
  );
}

/** Count of markdown files. O(1) when scan has mdFiles. */
export function getMarkdownFileCount(scan: ScanResult): number {
  if (scan.mdFiles) return scan.mdFiles.length;
  let count = 0;
  for (const f of scan.files) {
    if (isMarkdownFile(f.relativePath)) count++;
  }
  return count;
}
