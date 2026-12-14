/**
 * AI suggestion rules for broken wiki-links: the prompt and the parse of the
 * model reply. The provider call lives in adapters/ai-suggester.ts.
 */

import { stripMdExtension } from './vault-paths.js';
import { formatError } from './formatting/format.js';
import type { AISuggestion, LinkResolution, ScanResult } from './types.js';

/** Minimum confidence (0–1) to include a suggestion in the report. */
const MIN_CONFIDENCE = 0.5;

const PROMPT_TEMPLATE = `You are analyzing an Obsidian vault. The following wiki-links are broken (the target file does not exist).

For each broken link, suggest the most likely intended target from the file list below. Consider:
- Similar filenames (typos, renames)
- Contextual clues from the source file path
- Common naming patterns

Broken links:
{{brokenList}}

All files in vault:
{{fileList}}

Respond with valid JSON only. Format:
[
  {
    "brokenTarget": "the broken link target",
    "suggestedTarget": "path/to/likely/file",
    "confidence": 0.85,
    "reasoning": "short explanation"
  }
]

If no good match exists for a link, omit it from the array. Only suggest matches with confidence >= ${MIN_CONFIDENCE}.`;

function buildPrompt(brokenList: string, fileList: string): string {
  // Replacer functions, so "$&" or "$'" in a link target or file name stays literal.
  return PROMPT_TEMPLATE.replace('{{brokenList}}', () => brokenList).replace(
    '{{fileList}}',
    () => fileList,
  );
}

/** The prompt for the broken links, with the vault file list for context. */
export function buildSuggestionPrompt(
  brokenLinks: LinkResolution[],
  scan: ScanResult,
  maxSuggestions: number,
): string {
  const fileList = scan.mdFiles
    .map((f) => stripMdExtension(f.relativePath))
    .join('\n');
  const brokenList = brokenLinks
    .slice(0, maxSuggestions)
    .map(
      (r) =>
        `- "${r.link.target}" in file "${r.link.sourceFile}" (line ${r.link.line})`,
    )
    .join('\n');
  return buildPrompt(brokenList, fileList);
}

interface RawSuggestion {
  brokenTarget: string;
  suggestedTarget: string;
  confidence: number;
  reasoning: string;
}

function isValidRawSuggestion(value: unknown): value is RawSuggestion {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as RawSuggestion).brokenTarget === 'string' &&
    typeof (value as RawSuggestion).suggestedTarget === 'string' &&
    typeof (value as RawSuggestion).confidence === 'number' &&
    Number.isFinite((value as RawSuggestion).confidence) &&
    typeof (value as RawSuggestion).reasoning === 'string'
  );
}

/**
 * Parse the model reply into suggestions. A reply that is not valid JSON yields
 * no suggestions; `onParseFailure` receives the message so the caller decides
 * where it goes (this module does no I/O).
 */
export function parseSuggestions(
  text: string,
  brokenLinks: LinkResolution[],
  onParseFailure: (message: string) => void,
): AISuggestion[] {
  try {
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const raw: unknown[] = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(raw)) return [];
    const brokenMap = new Map(brokenLinks.map((r) => [r.link.target, r.link]));

    return raw
      .filter(isValidRawSuggestion)
      .filter(
        (s) => s.confidence >= MIN_CONFIDENCE && brokenMap.has(s.brokenTarget),
      )
      .map((s) => ({
        brokenLink: brokenMap.get(s.brokenTarget)!,
        suggestedTarget: s.suggestedTarget,
        confidence: s.confidence,
        reasoning: s.reasoning,
      }));
  } catch (err) {
    onParseFailure(
      `AI suggestions failed: could not parse AI response as JSON: ${formatError(err)}\n`,
    );
    return [];
  }
}
