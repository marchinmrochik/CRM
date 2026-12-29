import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';

it('keeps browser startup and volume cleanup on the disposable project despite overrides', async () => {
  const calls: string[][] = [];
  vi.stubEnv('COMPOSE_PROJECT_NAME', 'unrelated');
  vi.doMock('node:child_process', () => ({
    spawn(command: string, args: string[]) {
      if (command === 'docker') calls.push(args);
      const child = new EventEmitter();
      queueMicrotask(() => child.emit('close', 0));
      return child;
    },
  }));
  const previous = process.exitCode;
  try {
    await import('../scripts/test-e2e.mjs');
    const project = ['compose', '-p', 'jobhunt-crm-e2e', '-f', 'compose.e2e.yaml'];
    expect(calls).toEqual([
      [...project, 'up', '--detach', '--wait', '--wait-timeout', '180'],
      [...project, 'down', '--volumes'],
    ]);
  } finally {
    process.exitCode = previous;
    vi.doUnmock('node:child_process');
    vi.unstubAllEnvs();
  }
});
