import { test, expect } from './fixtures';
test('backups are opt-in, preserve edits and surface failures on Today', async ({ page }) => {
  await page.goto('/settings/data');
  const enabled = page.getByLabel('Enable daily backups');
  const keep = page.getByLabel('Copies to keep');
  const save = page.getByRole('button', { name: 'Save backup settings' });
  await expect(enabled).not.toBeChecked();
  await expect(keep).toHaveValue('7');
  await keep.fill('12');
  await save.click();
  await expect(page.getByText('Backup settings saved.')).toBeVisible();
  await page.reload();
  await expect(keep).toHaveValue('12');
  await enabled.check();
  await page.getByLabel('Local folder').fill('relative');
  await save.click();
  await expect(page.getByText('Enter a full local Windows folder path.')).toBeVisible();
  await expect(keep).toHaveValue('12');
  await enabled.uncheck();
  await page.getByLabel('Local folder').fill('');
  await keep.fill('7');
  await save.click();
  await expect(page.getByText('Backup settings saved.')).toBeVisible();
  const warning = 'The backup disk is full. Free space and save the settings again.';
  await page.route('**/api/v1/backups/status', (route) =>
    route.fulfill({ json: { enabled: true, last: null, active: false, warning } }),
  );
  await page.goto('/today');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(warning);
  await page.getByRole('link', { name: 'Backup settings' }).click();
  await expect(page.getByRole('heading', { name: 'Daily backup' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(warning);
  await page.screenshot({ path: 'test-results/backup-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(keep).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/backup-phone.png' });
});
