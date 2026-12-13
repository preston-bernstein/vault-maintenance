/**
 * AI-powered suggestions for broken wiki-links. Builds a prompt from broken links
 * and vault file list, calls the configured provider (see ai-providers/), and parses
 * JSON suggestions. No-ops when API key is missing or provider fails.
 */

import { formatError } from '../core/formatting/format.js';
import { log, isLogging, writeLogLine } from './logging/logger.js';
import { getApiKey, complete, PROVIDER_ENV } from './ai-providers/index.js';
import {
  buildSuggestionPrompt,
  parseSuggestions as parseSuggestionsCore,
} from '../core/ai-suggestions.js';
import type {
  AIConfig,
  AISuggestion,
  LinkResolution,
  ScanResult,
} from '../core/types.js';

/**
 * Use an AI provider to suggest likely targets for broken wiki-links.
 * Only runs when AI is enabled and the provider's API key is available.
 * Gracefully returns empty array on any failure.
 */
export async function suggestFixes(
  brokenLinks: LinkResolution[],
  scan: ScanResult,
  config: AIConfig,
  verbose = false,
): Promise<AISuggestion[]> {
  const apiKey = getApiKey(config.provider);
  const envVar = PROVIDER_ENV[config.provider];
  if (!apiKey) {
    const msg = `AI suggestions skipped: ${envVar} not set\n`;
    process.stderr.write(msg);
    if (isLogging()) await writeLogLine(msg);
    return [];
  }

  if (brokenLinks.length === 0) return [];

  try {
    const prompt = buildSuggestionPrompt(
      brokenLinks,
      scan,
      config.maxSuggestions,
    );

    const text = await complete(prompt, config, verbose);
    if (text === null) return [];
    return parseSuggestions(text, brokenLinks, verbose);
  } catch (err) {
    const msg = `AI suggestions failed: ${formatError(err)}\n`;
    process.stderr.write(msg);
    if (isLogging()) await writeLogLine(msg);
    return [];
  }
}

/** Exported for unit tests. Logs a parse failure to stderr (verbose) and the run log. */
export function parseSuggestions(
  text: string,
  brokenLinks: LinkResolution[],
  verbose = false,
): AISuggestion[] {
  return parseSuggestionsCore(text, brokenLinks, (message) => {
    void log(verbose, message);
  });
}
