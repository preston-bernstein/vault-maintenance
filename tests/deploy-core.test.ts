import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const deployDir = resolve(import.meta.dirname, '../deploy/core');

function readDeployFile(name: string): string {
  return readFileSync(resolve(deployDir, name), 'utf8');
}

function readRepoFile(name: string): string {
  return readFileSync(resolve(deployDir, '../..', name), 'utf8');
}

function expectContainsAll(text: string, expected: string[]): void {
  for (const snippet of expected) {
    expect(text, `missing: ${snippet}`).toContain(snippet);
  }
}

describe('deploy/core service unit', () => {
  const service = readDeployFile('vault-maintenance.service');

  it('is a oneshot that waits for the vault mount and accepts exit 1', () => {
    expectContainsAll(service, [
      'Type=oneshot',
      'RequiresMountsFor=/mnt/nas/obsidian-vault',
      'SuccessExitStatus=1',
    ]);
  });

  it('runs the CLI in a locked-down container', () => {
    expectContainsAll(service, [
      'docker run',
      '--rm',
      '--network none',
      '--read-only',
      '--tmpfs /tmp',
      '--cap-drop ALL',
      '--security-opt no-new-privileges',
      '/mnt/nas/obsidian-vault:/vault',
      '/etc/vault-maintenance/config.json:/config/config.json:ro',
      'vault-maintenance:latest',
      '--config /config/config.json',
    ]);
  });

  it('does not run a placeholder command', () => {
    expect(service).not.toContain('NotImplementedError');
  });
});

describe('deploy/core timer unit', () => {
  it('fires daily at 06:00 and catches up missed runs', () => {
    expectContainsAll(readDeployFile('vault-maintenance.timer'), [
      'OnCalendar=*-*-* 06:00:00',
      'Persistent=true',
    ]);
  });
});

describe('Dockerfile', () => {
  it('builds on node 22 and runs as the node user', () => {
    const dockerfile = readRepoFile('Dockerfile');
    expectContainsAll(dockerfile, [
      'node:22-bookworm-slim',
      'npm run build',
      'npm ci --omit=dev --ignore-scripts',
      'USER 1000:1000',
      'node',
      'dist/cli.js',
    ]);
    expect(dockerfile).not.toContain('NotImplementedError');
  });
});

describe('deploy/core pinning and release checks', () => {
  it('pins both FROM lines to a digest', () => {
    const froms = readRepoFile('Dockerfile')
      .split('\n')
      .filter((line) => line.startsWith('FROM '));
    expect(froms).toHaveLength(2);
    for (const line of froms) {
      expect(line).toMatch(
        /^FROM node:22-bookworm-slim@sha256:[0-9a-f]{64}( |$)/,
      );
    }
  });

  it('tags the build with the short commit SHA as well as latest', () => {
    const script = readDeployFile('deploy.sh');
    expectContainsAll(script, [
      'rev-parse --short HEAD',
      'vault-maintenance:${SHORT_SHA}',
      'vault-maintenance:latest',
    ]);
  });

  it('refuses to ship unless HEAD equals origin/main and the tree is clean', () => {
    const script = readDeployFile('deploy.sh');
    expectContainsAll(script, [
      'fetch -q origin main',
      'rev-parse HEAD',
      'rev-parse origin/main',
      'status --porcelain',
    ]);
    const main = script.slice(script.indexOf('main() {'));
    expect(main.indexOf('check_release')).toBeGreaterThan(-1);
    expect(main.indexOf('check_release')).toBeLessThan(
      main.indexOf('require_tools'),
    );
  });
});

describe('deploy/core config.json', () => {
  it('points at the mounted vault with AI off', () => {
    const config = JSON.parse(readDeployFile('config.json')) as {
      vaultPath: string;
      excludePatterns: string[];
      reportFolder: string;
      indexCheckDepth: number;
      ai: { enabled: boolean };
    };
    expect(config.vaultPath).toBe('/vault');
    expect(config.excludePatterns).toHaveLength(4);
    expect(config.reportFolder).toBe('Vault Reports');
    expect(config.indexCheckDepth).toBe(2);
    expect(config.ai.enabled).toBe(false);
  });
});

describe('deploy/core deploy.sh', () => {
  it('fails fast, defaults to core-agent, cleans up and enables the timer', () => {
    const script = readDeployFile('deploy.sh');
    expectContainsAll(script, [
      'set -euo pipefail',
      'SSH_HOST',
      'core-agent',
      'trap',
      'systemctl enable',
    ]);
    expect(script).not.toContain('NotImplementedError');
  });
});

describe('vault access', () => {
  it('mounts the vault read-only and only the report folder writable', async () => {
    const { readFileSync } = await import('node:fs');
    const unit = readFileSync(
      new URL('../deploy/core/vault-maintenance.service', import.meta.url),
      'utf8',
    );
    expect(unit).toContain('-v /mnt/nas/obsidian-vault:/vault:ro ');
    expect(unit).toContain(
      '-v "/mnt/nas/obsidian-vault/Vault Reports:/vault/Vault Reports" ',
    );
  });
});

describe('deploy/core build context', () => {
  const ignore = readRepoFile('.dockerignore');

  it('keeps git history, secrets and caches out of the image build', () => {
    expectContainsAll(ignore, [
      '.git',
      'node_modules',
      '.env',
      '*.pem',
      '*.key',
    ]);
  });
});
