/**
 * Write the report to the vault with a date-based filename.
 */

import { join } from 'node:path';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { formatError, toISODateString } from '../core/formatting/format.js';

/**
 * Write the report to the vault. Returns the written file path.
 * Handles same-day counter suffix (-2, -3, etc.).
 */
export async function writeReport(
  report: string,
  vaultPath: string,
  reportFolder: string,
  timestamp: Date,
): Promise<string> {
  const reportDir = join(vaultPath, reportFolder);
  await mkdir(reportDir, { recursive: true });

  const dateStr = toISODateString(timestamp);
  let filename = `${dateStr}.md`;

  const existing = await readdir(reportDir).catch((err) => {
    process.stderr.write(
      `Failed to read report directory: ${formatError(err)}\n`,
    );
    return [];
  });
  const sameDayReports = existing.filter(
    (f) => f.startsWith(dateStr) && f.endsWith('.md'),
  );

  if (sameDayReports.length > 0) {
    filename = `${dateStr}-${sameDayReports.length + 1}.md`;
  }

  const filePath = join(reportDir, filename);
  await writeFile(filePath, report, 'utf-8');

  return filePath;
}
