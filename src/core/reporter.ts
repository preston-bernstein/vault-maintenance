/**
 * Report generation and writing. generateReport() composes sections (see reporter/sections.ts)
 * into one markdown string. Writing it to the vault is adapters/report-writer.ts.
 */

import { indexReportHasIssues } from './index-checker.js';
import { isValidDate, toISODateString } from './formatting/format.js';
import {
  pushHeaderSection,
  pushBrokenLinksSection,
  pushAISuggestionsSection,
  pushAmbiguousLinksSection,
  pushStaleIndexesSection,
  pushSummarySection,
} from './reporter/sections.js';
import type { ReportData } from './types.js';

/** Build the full markdown report from report data. */
export function generateReport(data: ReportData): string {
  const lines: string[] = [];
  const ts = formatTimestamp(data.timestamp);
  const dateStr = toISODateString(data.timestamp);
  const reportsWithIssues = data.indexReports.filter(indexReportHasIssues);

  pushHeaderSection(lines, {
    dateStr,
    ts,
    totalFiles: data.totalFiles,
    totalLinks: data.totalLinks,
  });
  lines.push('---');
  pushBrokenLinksSection(lines, data.brokenLinks);
  pushAISuggestionsSection(lines, data.aiSuggestions);
  lines.push('');
  lines.push('---');
  pushAmbiguousLinksSection(lines, data.ambiguousLinks);
  lines.push('');
  lines.push('---');
  pushStaleIndexesSection(lines, reportsWithIssues);
  lines.push('---');
  pushSummarySection(lines, data, reportsWithIssues.length);

  return lines.join('\n');
}

function formatTimestamp(date: Date): string {
  const d = isValidDate(date) ? date : new Date();
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
