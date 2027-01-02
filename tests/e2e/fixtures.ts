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
/** Saves a synthetic vacancy through the API and returns its application. */
export async function addVacancy(
  page: Page,
  fields: { title: string; company: string; description?: string; source?: string },
): Promise<{ id: string; vacancyId: string }> {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const saved = await page.request.post('/api/v1/applications/quick', {
    headers,
    data: { description: 'Synthetic vacancy.', ...fields, allowRepeat: true },
  });
  if (!saved.ok()) throw new Error(await saved.text());
  const { id } = await saved.json();
  const application = await (await page.request.get(`/api/v1/applications/${id}`)).json();
  return { id, vacancyId: application.vacancy.id };
}
/** Opens one part of an application by its tab. */
export const openTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Parts of the application' })
    .getByRole('link', { name, exact: true })
    .click();
