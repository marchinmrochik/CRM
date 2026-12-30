import { test as base } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
export { expect } from '@playwright/test';
// The API allows 3000 reads a minute. Scenarios run faster than a person works, so one that could
// run out of reads halfway waits for the next minute first.
const readsPerScenario = 150;
export const test = base.extend<{ readLimit: void }>({
  readLimit: [
    async ({ request }, use) => {
      const response = await request.get('/api/v1/health/live');
      const limit = /r=(\d+); t=(\d+)/.exec(response.headers()['ratelimit'] ?? '');
      if (!limit) throw new Error('The API did not report its read limit.');
      if (Number(limit[1]) < readsPerScenario) await delay((Number(limit[2]) + 1) * 1000);
      await use();
    },
    { auto: true, timeout: 70000 },
  ],
});
