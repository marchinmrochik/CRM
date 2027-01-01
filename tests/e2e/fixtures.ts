import { test as base, type Page } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
export { expect } from '@playwright/test';
// The API allows 3000 reads and 120 changes a minute. Scenarios run faster than a person works, so
// one that could run out of them halfway waits for the next minute first.
const needed = { get: 150, post: 50 };
export const test = base.extend<{ requestLimits: void }>({
  requestLimits: [
    async ({ request }, use) => {
      for (const method of ['get', 'post'] as const) {
        const response = await request[method]('/api/v1/health/live');
        const limit = /r=(\d+); t=(\d+)/.exec(response.headers()['ratelimit'] ?? '');
        if (!limit) throw new Error('The API did not report its request limit.');
        if (Number(limit[1]) < needed[method]) await delay((Number(limit[2]) + 1) * 1000);
      }
      await use();
    },
    { auto: true, timeout: 140000 },
  ],
});
/** Answers the question that the app asks in its own window. */
export const respond = (page: Page, choice: 'yes' | 'no') =>
  page.locator(`[data-answer="${choice}"]`).click();
/** A resume can be made only from a profile with a confirmed fact. */
export const withProfile = (page: Page) =>
  page.route('**/api/v1/profile', (route) =>
    route.fulfill({ json: { revision: 1, content: { facts: [{ id: 'fact', approved: true }] } } }),
  );
