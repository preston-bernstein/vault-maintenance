/**
 * Vault scan: walk files, build path/name/filename indexes, and parse wiki-links
 * from every .md file. Reads files in parallel chunks to limit concurrency.
 */

import type { ScanResult, VaultFile, WikiLink } from '../core/types.js';
import { indexFiles } from '../core/scan-index.js';
import { walkDir, readFileContentSafe } from './vault-fs/vault-files.js';
import { writeLogLine, isLogging, log } from './logging/logger.js';
import { parseWikiLinks } from '../core/wiki-links/wiki-link-parser.js';

/** Max number of .md files read in parallel when extracting links. */
const READ_CONCURRENCY = 32;

export interface ScanOptions {
  vaultPath: string;
  excludePatterns: string[];
  verbose?: boolean;
}

/** Parse links from markdown files, reading in parallel chunks. */
async function extractLinks(
  mdFiles: VaultFile[],
  verbose: boolean,
): Promise<WikiLink[]> {
  const links: WikiLink[] = [];

  for (let i = 0; i < mdFiles.length; i += READ_CONCURRENCY) {
    const chunk = mdFiles.slice(i, i + READ_CONCURRENCY);
    const contents = await Promise.all(
      chunk.map((f) => readFileContentSafe(f.absolutePath)),
    );
    for (const [j, content] of contents.entries()) {
      if (content === null) {
        await log(
          verbose,
          `Warning: failed to read ${chunk[j].relativePath}, skipping\n`,
        );
        continue;
      }
      links.push(...parseWikiLinks(content, chunk[j].relativePath));
    }
  }

  return links;
}

function reportProgress(message: string, verbose: boolean | undefined): void {
  if (verbose) process.stderr.write(message);
  if (isLogging()) void writeLogLine(message);
}

export async function scanVault(options: ScanOptions): Promise<ScanResult> {
  const { vaultPath, excludePatterns, verbose } = options;

  const allPaths = await walkDir(vaultPath);
  const indexes = indexFiles(allPaths, vaultPath, excludePatterns);
  reportProgress(`Scanned ${indexes.files.length} files\n`, verbose);

  const links = await extractLinks(indexes.mdFiles, verbose ?? false);
  reportProgress(`Found ${links.length} links\n`, verbose);

  return { ...indexes, links };
}
