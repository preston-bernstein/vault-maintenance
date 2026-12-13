/**
 * Vault paths: glob-style exclude matching and relative path helpers.
 * Pure string work; the directory walk and file reads live in adapters/vault-fs.
 */

import { relative } from 'node:path';

const globCache = new Map<string, RegExp>();

function getGlobRegex(pattern: string): RegExp {
  let re = globCache.get(pattern);
  if (re) return re;
  const regexStr = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '{{GLOBSTAR}}')
    .replace(/\*/g, '[^/]*')
    .replace(/\{\{GLOBSTAR\}\}/g, '.*');
  re = new RegExp(`^${regexStr}$`);
  globCache.set(pattern, re);
  return re;
}

/**
 * Check if a relative path matches any of the exclude patterns.
 * Supports glob-like patterns: ** (any depth), * (any segment).
 */
export function matchesExclude(
  relativePath: string,
  patterns: string[],
): boolean {
  for (const pattern of patterns) {
    if (matchGlob(relativePath, pattern)) return true;
  }
  return false;
}

function matchGlob(path: string, pattern: string): boolean {
  if (path === pattern) return true;

  if (!pattern.includes('/') && !pattern.includes('*')) {
    return path === pattern || path.endsWith('/' + pattern);
  }

  return getGlobRegex(pattern).test(path);
}

export function toRelativePath(
  absolutePath: string,
  vaultRoot: string,
): string {
  return relative(vaultRoot, absolutePath);
}

/** Last path segment (e.g. "Folder/Page One" → "Page One"). */
export function lastPathSegment(path: string): string {
  if (typeof path !== 'string') return '';
  const i = path.lastIndexOf('/');
  return i === -1 ? path : path.slice(i + 1);
}

export function isMarkdownFile(filePath: string): boolean {
  return filePath.endsWith('.md');
}

const MD_EXT_REGEX = /\.md$/;

export function stripMdExtension(path: string): string {
  return path.replace(MD_EXT_REGEX, '');
}
