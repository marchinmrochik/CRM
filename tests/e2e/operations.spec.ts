import { test, expect } from './fixtures';
test('background operations preserve failures and expose automatic and manual recovery', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/settings');
  await page.getByRole('link', { name: 'System activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recent tasks' })).toBeVisible();
  await page.getByLabel('Test task behaviour').selectOption('transient');
  await page.getByRole('button', { name: 'Run test task' }).click();
  const detail = page.locator('.operation-detail');
  await expect(detail.locator('.section-title > .badge').first()).toHaveText('succeeded', {
    timeout: 20000,
  });
  await expect(detail.locator('.attempt-card')).toHaveCount(2);
  await expect(detail).toContainText('DIAGNOSTIC_TRANSIENT');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/screens/recovery.png', fullPage: true });
  await page.getByLabel('Test task behaviour').selectOption('exhausted');
  await page.getByRole('button', { name: 'Run test task' }).click();
  await expect(detail.getByRole('button', { name: 'Retry task' })).toBeVisible({
    timeout: 25000,
  });
  await expect(detail.locator('.attempt-card')).toHaveCount(3);
  await detail.getByRole('button', { name: 'Retry task' }).click();
  await expect(detail.locator('.section-title > .badge').first()).toHaveText('succeeded', {
    timeout: 15000,
  });
  await expect(detail.locator('.attempt-card')).toHaveCount(4);
  await page.getByTestId('language-switch').selectOption('ru');
  await expect(page.getByRole('heading', { name: 'История попыток' })).toBeVisible();
  await page.getByTestId('language-switch').selectOption('uk');
  await expect(page.getByRole('heading', { name: 'Історія спроб' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: 'test-results/screens/mobile-history.png', fullPage: true });
});
