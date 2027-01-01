import { test, expect } from './fixtures';
import { randomUUID } from 'node:crypto';

test('owner analytics records, corrects and exports evidence for an isolated submission cohort', async ({
  page,
}) => {
  const source = `Synthetic Analytics ${randomUUID().slice(0, 8)}`;
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const company = await (
    await page.request.post('/api/v1/companies', { headers, data: { name: source } })
  ).json();
  const vacancy = await (
    await page.request.post('/api/v1/vacancies', {
      headers,
      data: {
        companyId: company.id,
        title: 'Synthetic Analytics React Engineer',
        description: 'React required.',
        source,
      },
    })
  ).json();
  const app = await (
    await page.request.post('/api/v1/applications', { headers, data: { vacancyId: vacancy.id } })
  ).json();
  await page.request.post(`/api/v1/applications/${app.id}/transition`, {
    headers,
    data: {
      revision: 0,
      status: 'applied',
      submittedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
      noResume: true,
    },
  });
  await page.goto(`/applications/${app.id}`);
  await expect(page.getByRole('heading', { name: 'Observed milestones' })).toHaveCount(0);
  await page.getByLabel('New status').selectOption('interview');
  await page.getByRole('button', { name: 'Update status' }).click();
  await expect(page.getByText('Applied → Interview')).toBeVisible();
  await page.getByLabel('New status').selectOption('rejected');
  await page.getByText('Another date or a correction').click();
  await page.getByLabel('Correct the last status and exclude it from statistics').check();
  await page.getByRole('button', { name: 'Update status' }).click();
  await expect(page.getByText('Status correction', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Statistics', exact: true }).click();
  await page.getByLabel('Captured source').selectOption(source);
  const submitted = page.locator('.stat-card').filter({ hasText: /^Submitted/ });
  await expect(submitted.locator('strong')).toHaveText('1');
  await expect(page.getByRole('heading', { name: 'Source comparison' })).toBeVisible();
  const query = `source=${encodeURIComponent(source)}`;
  const live = await (await page.request.get(`/api/v1/analytics?${query}`)).json();
  const exported = await (await page.request.get(`/api/v1/analytics/export?${query}`)).json();
  expect(exported.stages).toEqual(live.stages);
  expect(exported.submitted).toBe(1);
  expect(exported.responseTime.sample).toBe(1);
  expect(exported.ids.interview).toEqual([]);
  expect(exported.ids.recruiter_response).toEqual([app.id]);
  await page
    .getByRole('button', { name: /^Responses: 1/ })
    .first()
    .click();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: /Synthetic Analytics React Engineer/ }),
  ).toHaveAttribute('href', '/applications/' + app.id);
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/stats-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole('heading', { name: 'Observed conversion' })
    .evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: 'test-results/stats-phone.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel('Submitted from (UTC)').fill('2026-10-05');
  await page.getByLabel('Submitted through (UTC)').fill('2026-10-01');
  await expect(page.locator('.error[role="alert"]')).toContainText('End date');
  await page.getByRole('button', { name: 'Reset cohort' }).click();
  await page.getByLabel('Captured source').selectOption(source);
  await expect(submitted.locator('strong')).toHaveText('1');
  await page.getByTestId('language-switch').selectOption('ru');
  await expect(
    page.getByRole('heading', { name: 'Конверсия по подтверждённым этапам' }),
  ).toBeVisible();
  await page.getByTestId('language-switch').selectOption('ru');
  await expect(page.getByRole('heading', { name: 'Сравнение резюме' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: 'test-results/screens/owner-mobile.png', fullPage: true });
  expect((await page.request.get('/api/v1/export/json')).ok()).toBe(true);
});
