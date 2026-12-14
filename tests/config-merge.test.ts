import { describe, it, expect } from 'vitest';
import { DEFAULTS, mergeConfig } from '../src/core/config-merge.js';

describe('mergeConfig', () => {
  it('returns a copy of the defaults for anything that is not an object', () => {
    for (const input of [null, undefined, 'text', 5, true, []]) {
      expect(mergeConfig(input)).toStrictEqual({ ...DEFAULTS });
    }
  });

  it('turns a missing or blank logDir into undefined', () => {
    expect(mergeConfig({}).logDir).toBeUndefined();
    expect(mergeConfig({ logDir: '' }).logDir).toBeUndefined();
    expect(mergeConfig({ logDir: '   ' }).logDir).toBeUndefined();
    expect(mergeConfig({ logDir: 5 }).logDir).toBeUndefined();
  });

  it('trims a logDir that has text', () => {
    expect(mergeConfig({ logDir: '  /var/log/v  ' }).logDir).toBe('/var/log/v');
  });

  it('takes the openai default model when the provider is openai', () => {
    const ai = mergeConfig({ ai: { provider: 'openai' } }).ai;
    expect(ai.provider).toBe('openai');
    expect(ai.model).toBe('gpt-4o-mini');
  });

  it('falls back to claude for an unknown provider', () => {
    const ai = mergeConfig({ ai: { provider: 'bogus' } }).ai;
    expect(ai.provider).toBe('claude');
    expect(ai.model).toBe(DEFAULTS.ai.model);
  });

  it('keeps the claude provider', () => {
    expect(mergeConfig({ ai: { provider: 'claude' } }).ai.provider).toBe(
      'claude',
    );
  });
});
