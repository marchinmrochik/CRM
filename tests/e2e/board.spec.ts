import { test, expect } from './fixtures';
test('board uses drag, the keyboard and URL filters while failed moves keep the original card', async ({
  page,
}) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const stamp = Date.now();
  const title = 'Board engineer ' + stamp;
  const create = await page.request.post('/api/v1/applications/quick', {
    headers,
    data: {
      title,
      company: 'Synthetic Board',
      description: 'Synthetic board job',
      url: 'https://example.com/jobs/board/' + stamp,
    },
  });
  expect(create.status()).toBe(201);
  const { id } = await create.json();
  await page.goto('/applications?q=' + stamp);
  await page.getByRole('button', { name: 'Board view' }).click();
  const card = page.locator('.board-card').filter({ hasText: title });
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  const confirm = page.getByRole('button', { name: 'Confirm move' });
  await expect(column('Saved').getByText(title)).toBeVisible();
  await card.dragTo(column('Applied'));
  await page.getByLabel('Resume actually sent').selectOption('none');
  await confirm.click();
  await expect(column('Applied').getByText(title)).toBeVisible();
  const menu = page.getByLabel('Move ' + title);
  await expect(menu.locator('option', { hasText: 'Saved' })).toHaveCount(0);
  await card.dragTo(column('Saved'));
  await confirm.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('cannot return to draft');
  await page.keyboard.press('Escape');
  await expect(column('Applied').getByText(title)).toBeVisible();
  await menu.focus();
  for (const key of ['Space', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: title })).toContainText('Responded');
  await expect(column('Responded').getByText(title)).toBeVisible();
  await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('example.com');
  await page.getByRole('combobox', { name: 'Submitted resume', exact: true }).selectOption('none');
  await page.getByLabel('Submitted from (UTC)').fill('2020-01-01');
  await page.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption('oldest');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Sort by', exact: true })).toHaveValue('oldest');
  await expect(page.getByRole('combobox', { name: 'Submitted resume', exact: true })).toHaveValue(
    'none',
  );
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toHaveValue(
    'example.com',
  );
  await expect(card).toBeVisible();
  await expect(card.getByRole('link')).toHaveAttribute('href', '/applications/' + id);
  await page.screenshot({ path: 'test-results/board-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await card.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: 'test-results/board-phone.png' });
  await page.getByRole('button', { name: 'List view' }).click();
  await expect(page.getByText(title)).toBeVisible();
});
test('500 cards render in bounded batches', async ({ page }) => {
  const items = Array.from({ length: 500 }, (_, i) => ({
    id: String(i),
    status: 'draft',
    revision: 0,
    vacancy: { title: 'Example ' + i, source: 'Manual', company: { name: 'Example' } },
    actions: [],
    nextStatuses: ['applied'],
  }));
  await page.route('**/api/v1/applications?view=board', (r) =>
    r.fulfill({ json: { items, total: 500, page: 1, pageSize: 500, sources: ['Manual'] } }),
  );
  await page.goto('/applications?view=board');
  await expect(page.locator('.board-card')).toHaveCount(12);
  await page.getByRole('button', { name: 'Show more applications' }).click();
  await expect(page.locator('.board-card')).toHaveCount(32);
});
