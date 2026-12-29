import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const majors = (path: string, pattern: RegExp) =>
  [...read(path).matchAll(pattern)].map((found) => found[1]);

describe('Node version', () => {
  const nvmrc = read('.nvmrc').trim();

  it('is the one CI tests', () => {
    expect(
      majors('.github/workflows/ci.yml', /node-versions: '\["(\d+)"\]'/g),
    ).toEqual([nvmrc]);
  });

  it('is the one the image runs', () => {
    expect(new Set(majors('Dockerfile', /^FROM node:(\d+)/gm))).toEqual(
      new Set([nvmrc]),
    );
  });

  it('is the one the types describe', () => {
    expect(majors('package.json', /"@types\/node": "\^?(\d+)/g)).toEqual([
      nvmrc,
    ]);
  });
});
