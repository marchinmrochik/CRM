import { test, expect } from './fixtures';

test('the owner turns on notifications, keeps them after a reload and sends a test', async ({
  page,
}) => {
  await page.goto('/settings');
  const panel = page
    .locator('.settings-panel')
    .filter({ has: page.getByRole('heading', { name: 'Windows notifications' }) });
  await expect(panel.getByLabel('Show notifications')).not.toBeChecked();
  await panel.getByLabel('Show notifications').check();
  await panel.getByLabel('How often').selectOption({ label: 'Every 4 h' });
  await panel.getByLabel('Quiet from').fill('22:30');
  await panel.getByRole('button', { name: 'Save notifications' }).click();
  await expect(panel.getByText('Notifications saved.')).toBeVisible();
  await page.reload();
  await expect(panel.getByLabel('Show notifications')).toBeChecked();
  await expect(panel.getByLabel('How often')).toHaveValue('240');
  await expect(panel.getByLabel('Quiet from')).toHaveValue('22:30');
  await panel.getByRole('button', { name: 'Send a test notification' }).click();
  await expect(panel.getByText('Sent. If you did not see it')).toBeVisible({ timeout: 15000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/screens/notifications-phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await panel.getByLabel('Show notifications').uncheck();
  await panel.getByRole('button', { name: 'Save notifications' }).click();
  await expect(panel.getByText('Notifications saved.')).toBeVisible();
});
