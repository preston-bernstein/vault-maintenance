import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    sequence: { shuffle: true }, // ts-shuffled-tests: an order-dependent test fails on some seeds
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json'], // coverage-final.json feeds ts-changed-line-coverage
      enabled: true,
      include: ['src/**/*.ts'],
      exclude: [
        'src/cli.ts', // process entry: argv and exit codes only
        'src/run-pipeline.ts',
        'src/core/types.ts',
        '**/*.test.ts',
      ],
      thresholds: {
        lines: 95,
        functions: 95,
        statements: 95,
        branches: 80,
      },
    },
  },
});
