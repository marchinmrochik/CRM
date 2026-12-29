import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect } from './fixtures';
const headers = {
  Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
  'X-Jobhunt-Client': 'web',
};
test.setTimeout(150000);
async function route(request: APIRequestContext, value: unknown) {
  const path = '/api/v1/settings/ai.routing';
  const { version } = await (await request.get(path)).json();
  expect((await request.put(path, { headers, data: { version, value } })).status()).toBe(200);
}
async function create(page: Page, path: string, data: unknown) {
  const response = await page.request.post(`/api/v1/${path}`, { headers, data });
  expect(response.status(), path).toBe(201);
  return response.json();
}
/** A draft for a vacancy of the longest accepted length. */
async function longDraft(page: Page) {
  const profile = await (await page.request.get('/api/v1/profile')).json();
  if (!profile) {
    const facts = [
      {
        id: crypto.randomUUID(),
        kind: 'skill',
        title: 'Skills',
        text: 'React, TypeScript.',
        approved: true,
      },
    ];
    const content = {
      name: 'Alex Morgan',
      headline: 'Engineer',
      email: '',
      phone: '',
      location: '',
      website: '',
      facts,
    };
    const saved = await page.request.put('/api/v1/profile', {
      headers,
      data: { revision: 0, content },
    });
    expect(saved.ok()).toBe(true);
  }
  const company = await create(page, 'companies', { name: `Synthetic AI Company ${Date.now()}` });
  const vacancy = await create(page, 'vacancies', {
    companyId: company.id,
    title: 'Synthetic long vacancy',
    description: `React required.\n${'Long synthetic text. '.repeat(3000)}`
      .slice(0, 59999)
      .padEnd(60000, '.')
      .replace(/ $/, '.'),
  });
  expect(vacancy.description).toHaveLength(60000);
  return create(page, 'resume-drafts', { name: 'Synthetic AI draft', vacancyId: vacancy.id });
}
test.afterEach(async ({ page }) => route(page.request, {}));

test('a tailored resume continues by hand when AI is off', async ({ page }) => {
  await route(page.request, { all: { provider: 'none' } });
  const draft = await longDraft(page);
  await page.goto(`/?view=resumes&draft=${draft.id}`);
  await expect(page.getByText(/AI is off\. You can add requirements/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analyze saved draft' })).toHaveCount(0);
  const refused = await page.request.post(`/api/v1/resume-drafts/${draft.id}/analyze`, {
    headers,
    data: { revision: 0, consent: true },
  });
  expect(refused.status()).toBe(400);
  expect((await refused.json()).code).toBe('AI_OFF');
  await page.getByRole('button', { name: 'Add requirement', exact: true }).click();
  await page.getByLabel('Exact vacancy quote').fill('React required.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('button', { name: 'Review and publish' }).click();
  await page.getByRole('dialog').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Publish version and PDF' }).click();
  await expect(page).toHaveURL(/version=/, { timeout: 30000 });
});
test('AI analyses a long vacancy, reports failures and can be cancelled', async ({ page }) => {
  await route(page.request, { all: { provider: 'fake', model: 'slow' } });
  const draft = await longDraft(page);
  await page.goto(`/?view=resumes&draft=${draft.id}`);
  const start = page.getByRole('button', { name: 'Analyze saved draft' });
  await page.getByRole('checkbox', { name: /Send this vacancy/ }).check();
  await start.click();
  await expect(page.getByText(/AI is working/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Cancelled. Nothing was changed.')).toBeVisible();

  await route(page.request, { all: { provider: 'fake', model: 'limit' } });
  await page.getByRole('checkbox', { name: /Send this vacancy/ }).check();
  await start.click();
  await expect(page.getByText(/The AI usage limit is reached/)).toBeVisible({ timeout: 20000 });

  await route(page.request, { all: { provider: 'fake', model: 'invalid-once' } });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Extracted requirements' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText(/of 60,000 characters, without the middle part/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept suggestion' })).toBeVisible();
  const saved = await (await page.request.get(`/api/v1/resume-drafts/${draft.id}`)).json();
  expect(saved.revision).toBe(0);
  for (const locale of ['ru', 'uk']) {
    await page.getByTestId('language-switch').selectOption(locale);
    await expect(page.getByText(/60\s000 (символов|символів)/)).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
