import type { APIRequestContext } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { test, expect } from './fixtures';
import { sessionFile } from './session';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
const settings = parse(readFileSync('.env'));
const headers = {
  Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
  'X-Jobhunt-Client': 'web',
};
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
/** Every address of the API from its own description, so a new one is covered by itself. */
async function endpoints(request: APIRequestContext) {
  const { paths } = (await (await request.get('/api/docs-json')).json()) as {
    paths: Record<string, Record<string, unknown>>;
  };
  return Object.entries(paths)
    .filter(([path]) => !/\/(?:auth|health)\//.test(path))
    .flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => ({
        method: method as Method,
        path: path.replace(/\{[^}]+\}/g, '7b0f1ab6-6d8c-4c7a-9d35-0a2f0e0f8a11'),
      })),
    );
}
async function expectRefused(request: APIRequestContext, all: { method: Method; path: string }[]) {
  for (const { method, path } of all) {
    const send = () =>
      request.fetch(path, { method, headers, ...(method === 'get' ? {} : { data: {} }) });
    let response = await send();
    if (response.status() === 429) {
      // More addresses than changes that the API allows in one minute.
      await delay(61000);
      response = await send();
    }
    expect(response.status(), `${method} ${path}`).toBe(401);
  }
}
test.describe('with its own session', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('every private feature rejects anonymous reads and revokes access on logout', async ({
    request,
    playwright,
  }) => {
    const ownerRequest = await playwright.request.newContext({
      baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
      storageState: sessionFile,
    });
    test.setTimeout(240000);
    const all = await endpoints(ownerRequest);
    expect(all.length).toBeGreaterThan(80);
    await expectRefused(request, all);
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
    await expectRefused(
      request,
      all.filter(({ method }) => method === 'get'),
    );
  });
});
test('invalid filters and mutations fail without writing domain records', async ({ request }) => {
  const before = await (await request.get('/api/v1/applications')).json();
  for (const query of ['page=-1', 'page=1.5', 'status=unknown', 'q=' + 'x'.repeat(201)])
    expect((await request.get('/api/v1/applications?' + query)).status(), query).toBe(400);
  const vacancy = { title: 'Role', company: 'Example', description: 'Text' };
  for (const wrong of [
    { company: '' },
    { title: 'x'.repeat(201) },
    { url: 'javascript:alert(1)' },
    { channel: 'unknown' },
  ])
    expect(
      (
        await request.post('/api/v1/applications/quick', {
          headers,
          data: { ...vacancy, ...wrong },
        })
      ).status(),
    ).toBe(400);
  expect(await (await request.get('/api/v1/applications')).json()).toEqual(before);
  expect((await request.get('/api/v1/analytics?from=2026-11-03&to=2026-11-01')).status()).toBe(400);
  expect(
    (
      await request.post('/api/v1/applications/quick', {
        headers: { Origin: headers.Origin },
        data: vacancy,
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
  await page.getByRole('link', { name: 'Statistics', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Statistics', exact: true })).toBeVisible();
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
