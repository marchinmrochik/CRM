import { test, expect } from './fixtures';

test('the demo shows the whole path by itself and leaves the own data alone', async ({ page }) => {
  test.setTimeout(400000);
  const own = await (await page.request.get('/api/v1/overview')).json();
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const panel = page.locator('.demo-panel');
  try {
    await expect(panel).toContainText('Step 1 of', { timeout: 30000 });
    await expect(page.getByText('Demo: all data here is invented.')).toBeVisible();
    // Pause, the next step and a reload keep the place.
    await panel.getByRole('button', { name: 'Pause' }).click();
    await expect(panel.getByRole('button', { name: 'Continue' })).toBeVisible();
    // Faster than any speed that a person can choose.
    const speed = panel.getByLabel('Speed');
    await speed.evaluate((select: HTMLSelectElement) => (select.options[2].value = '0.02'));
    await speed.selectOption({ index: 2 });
    await panel.getByRole('button', { name: 'Continue' }).click();
    await expect(panel.getByRole('button', { name: 'Look around' })).toBeVisible({
      timeout: 330000,
    });
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await page.goto('/resume');
    await expect(page.getByText('Senior QA Automation Engineer · Maple Health')).not.toHaveCount(0);
    const refused = await page.request.put('/api/v1/settings/ai.routing', {
      headers: { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' },
      data: { version: 1, value: {} },
    });
    expect(refused.status()).toBe(403);
    await page.getByRole('button', { name: 'Leave the demo' }).first().click();
    await expect(page).toHaveURL('/today');
    await expect(page.getByText('Demo: all data here is invented.')).toBeHidden();
  } finally {
    await page.request.post('/api/v1/demo/stop', {
      headers: { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' },
      data: {},
    });
  }
  expect(await (await page.request.get('/api/v1/overview')).json()).toEqual(own);
});
