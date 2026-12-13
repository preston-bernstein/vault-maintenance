/**
 * Read and write the phase handoff files (scan JSON, analysis JSON). The JSON
 * shape lives in core/serialization.ts.
 */

import { readFile, writeFile } from 'node:fs/promises';
import {
  deserializeReportData,
  deserializeScanResult,
} from '../core/serialization.js';
import type { ReportData, ScanResult } from '../core/types.js';

export async function readScanResultFromFile(
  path: string,
): Promise<ScanResult> {
  const content = await readFile(path, 'utf-8');
  return deserializeScanResult(content);
}

export async function readReportDataFromFile(
  path: string,
): Promise<ReportData> {
  const content = await readFile(path, 'utf-8');
  return deserializeReportData(content);
}

export async function writeToFile(
  path: string,
  content: string,
): Promise<void> {
  await writeFile(path, content, 'utf-8');
}
