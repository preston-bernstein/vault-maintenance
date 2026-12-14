import { describe, it, expect } from 'vitest';
import {
  deserializeReportData,
  deserializeScanResult,
  serializeReportData,
  serializeScanResult,
} from '../src/core/serialization.js';
import type { ReportData, ScanResult, VaultFile } from '../src/core/types.js';

const NOTE: VaultFile = {
  relativePath: 'A/Note.md',
  name: 'Note',
  absolutePath: '/v/A/Note.md',
};
const IMAGE: VaultFile = {
  relativePath: 'A/pic.png',
  name: 'pic',
  absolutePath: '/v/A/pic.png',
};

function makeScan(): ScanResult {
  return {
    files: [NOTE, IMAGE],
    mdFiles: [NOTE],
    links: [],
    fileIndex: new Map([[NOTE.relativePath, NOTE]]),
    nameIndex: new Map([['Note', [NOTE]]]),
    filenameIndex: new Map([['Note.md', [NOTE]]]),
  };
}

describe('scan result wire format', () => {
  it('writes the maps as plain objects, indented by two spaces', () => {
    const json = serializeScanResult(makeScan());
    expect(json).toBe(
      JSON.stringify(
        {
          files: [NOTE, IMAGE],
          mdFiles: [NOTE],
          links: [],
          fileIndex: { 'A/Note.md': NOTE },
          nameIndex: { Note: [NOTE] },
          filenameIndex: { 'Note.md': [NOTE] },
        },
        null,
        2,
      ),
    );
  });

  it('round-trips every field, including the maps', () => {
    const scan = makeScan();
    expect(deserializeScanResult(serializeScanResult(scan))).toEqual(scan);
  });

  it('keeps the stored mdFiles list instead of recomputing it', () => {
    const json = JSON.stringify({
      files: [NOTE, IMAGE],
      mdFiles: [IMAGE],
      links: [],
      fileIndex: {},
      nameIndex: {},
      filenameIndex: {},
    });
    expect(deserializeScanResult(json).mdFiles).toEqual([IMAGE]);
  });

  it('derives mdFiles from files when an older file has none', () => {
    const json = JSON.stringify({
      files: [IMAGE, NOTE],
      links: [],
      fileIndex: {},
      nameIndex: {},
      filenameIndex: {},
    });
    expect(deserializeScanResult(json).mdFiles).toEqual([NOTE]);
  });
});

describe('scan result wire format, indexes', () => {
  it('reads missing indexes as empty maps', () => {
    const scan = deserializeScanResult(
      JSON.stringify({ files: [], links: [] }),
    );
    expect(scan.fileIndex).toEqual(new Map());
    expect(scan.nameIndex).toEqual(new Map());
    expect(scan.filenameIndex).toEqual(new Map());
    expect(scan.mdFiles).toEqual([]);
  });

  it('turns present indexes into maps with their entries', () => {
    const scan = deserializeScanResult(serializeScanResult(makeScan()));
    expect(scan.fileIndex.get('A/Note.md')).toEqual(NOTE);
    expect(scan.nameIndex.get('Note')).toEqual([NOTE]);
    expect(scan.filenameIndex.get('Note.md')).toEqual([NOTE]);
  });
});

describe('report data wire format', () => {
  const data: ReportData = {
    timestamp: new Date('2026-02-08T14:30:00.000Z'),
    totalFiles: 3,
    totalLinks: 4,
    brokenLinks: [],
    ambiguousLinks: [],
    indexReports: [],
    aiSuggestions: [],
  };

  it('writes the timestamp as an ISO string, indented by two spaces', () => {
    expect(serializeReportData(data)).toBe(
      JSON.stringify(
        { ...data, timestamp: '2026-02-08T14:30:00.000Z' },
        null,
        2,
      ),
    );
  });

  it('round-trips and restores the timestamp as a Date', () => {
    const back = deserializeReportData(serializeReportData(data));
    expect(back).toEqual(data);
    expect(back.timestamp).toBeInstanceOf(Date);
  });
});
