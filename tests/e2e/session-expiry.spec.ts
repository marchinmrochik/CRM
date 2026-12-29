import { test, expect } from './fixtures';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
const settings = parse(readFileSync('.env'));
const password = process.env.OWNER_PASSWORD ?? settings.OWNER_PASSWORD;
const headers = {
  Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
  'X-Jobhunt-Client': 'web',
};
// This scenario ends its session, never the shared one.
test.use({ storageState: { cookies: [], origins: [] } });

test('typed text survives an ended session and is cleared by signing out', async ({ page }) => {
  const post = async (path: string, data: object) =>
    (await page.request.post(`/api/v1/${path}`, { headers, data })).json();
  await post('auth/login', { password });
  const company = await post('companies', { name: `Session Company ${Date.now()}` });
  const vacancy = await post('vacancies', {
    companyId: company.id,
    title: 'Session Engineer',
    description: 'Synthetic vacancy.',
  });
  const { id } = await post('applications', { vacancyId: vacancy.id });
  const cover = page.getByRole('dialog', { name: 'Sign in again' });
  const signIn = async () => {
    await cover.getByLabel('Owner password').fill(password);
    await cover.getByRole('button', { name: 'Open workspace' }).click();
    await expect(cover).toHaveCount(0);
  };

  await page.goto(`/applications/${id}`);
  const note = page.getByRole('textbox', { name: 'Note', exact: true });
  await note.fill('Typed before the session ended.');
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(cover).toBeVisible();
  await expect(cover.getByLabel('Owner password')).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(cover).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cover.locator('.login-card')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/screens/session-ended.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn();
  await expect(note).toHaveValue('Typed before the session ended.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.locator('.note')).toHaveText(/Typed before the session ended\./);

  // An open window stays open, and pages that refresh by themselves wait for the sign-in.
  await page.goto('/applications/vacancies');
  await page.getByRole('button', { name: 'Save vacancy', exact: true }).click();
  await page.getByLabel('Role title').fill('Typed in a window');
  await page.getByLabel('Full job description').fill('Synthetic vacancy.');
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await signIn();
  await expect(page.getByLabel('Role title')).toHaveValue('Typed in a window');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Typed in a window' })).toBeVisible();

  await page.goto('/settings/system');
  await expect(page.getByRole('heading', { name: 'Recent tasks' })).toBeVisible();
  await page.context().clearCookies();
  await expect(cover).toBeVisible();
  let requests = 0;
  page.on('request', (request) => (requests += Number(request.url().includes('/api/'))));
  await page.waitForTimeout(5000);
  expect(requests).toBeLessThanOrEqual(1);
  await signIn();
  await expect.poll(() => requests).toBeGreaterThan(5);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Job Search OS' })).toBeVisible();
  await expect(cover).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.login-card')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
});
