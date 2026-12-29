import { test, expect } from './fixtures';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
const settings = parse(readFileSync('.env'));
const headers = {
  Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
  'X-Jobhunt-Client': 'web',
};
const protectedReads = [
  'today',
  'reminders?zone=UTC',
  'companies',
  'vacancies',
  'applications',
  'profile',
  'resumes',
  'analytics',
  'analytics/export',
  'operations',
  'preparation/catalog',
  'preparation/overview',
  'preparation/questions',
  'preparation/questions/export',
  'export/json',
  'export/csv',
];
test.describe('with its own session', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('every private feature rejects anonymous reads and revokes access on logout', async ({
    request,
  }) => {
    for (const path of protectedReads)
      expect((await request.get('/api/v1/' + path)).status(), path).toBe(401);
    expect(
      (
        await request.post('/api/v1/auth/login', {
          headers,
          data: { password: process.env.OWNER_PASSWORD ?? settings.OWNER_PASSWORD },
        })
      ).status(),
    ).toBe(200);
    const auth = await request.get('/api/v1/auth/me');
    expect(await auth.json()).toMatchObject({ authenticated: true });
    const ready = await request.get('/api/v1/health/ready');
    const body = JSON.stringify(await ready.json());
    for (const secret of [
      process.env.OWNER_PASSWORD ?? settings.OWNER_PASSWORD,
      process.env.SESSION_SECRET ?? settings.SESSION_SECRET,
      process.env.POSTGRES_PASSWORD ?? settings.POSTGRES_PASSWORD,
    ])
      if (secret) expect(body).not.toContain(secret);
    await request.post('/api/v1/auth/logout', { headers, data: {} });
    for (const path of protectedReads)
      expect((await request.get('/api/v1/' + path)).status(), path).toBe(401);
  });
});
test('invalid filters and mutations fail without writing domain records', async ({ request }) => {
  const before = await (await request.get('/api/v1/companies')).json();
  for (const query of ['page=-1', 'page=1.5', 'status=unknown', 'q=' + 'x'.repeat(201)])
    expect((await request.get('/api/v1/applications?' + query)).status(), query).toBe(400);
  for (const payload of [
    { name: '' },
    { name: 'x'.repeat(201) },
    { name: 'Unsafe', website: 'javascript:alert(1)' },
  ])
    expect((await request.post('/api/v1/companies', { headers, data: payload })).status()).toBe(
      400,
    );
  expect(await (await request.get('/api/v1/companies')).json()).toEqual(before);
  expect((await request.get('/api/v1/analytics?from=2026-11-03&to=2026-11-01')).status()).toBe(400);
  expect(
    (
      await request.post('/api/v1/companies', {
        headers: { Origin: headers.Origin },
        data: { name: 'Missing client header' },
      })
    ).status(),
  ).toBe(403);
});
test('application URL restores filters and survive reload and Back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Applications', exact: true }).click();
  await page.getByLabel('Search applications').fill('nonexistent-role-fixture');
  await page.getByLabel('Filter status').selectOption('applied');
  await expect(page).toHaveURL(/q=nonexistent-role-fixture&status=applied/);
  await page.getByRole('link', { name: 'Companies', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Companies', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Search applications')).toHaveValue('nonexistent-role-fixture');
  await expect(page.getByLabel('Filter status')).toHaveValue('applied');
  await page.reload();
  await expect(page.getByLabel('Search applications')).toHaveValue('nonexistent-role-fixture');
  await expect(page.getByLabel('Filter status')).toHaveValue('applied');
  await page.getByRole('link', { name: 'Applications', exact: true }).click();
  await expect(page.getByLabel('Search applications')).toHaveValue('');
  await expect(page).toHaveURL(/\/applications$/);
});
