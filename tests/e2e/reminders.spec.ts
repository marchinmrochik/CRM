import { test, expect } from './fixtures';
test('reminder periods recalculate due items, respect dismissal and require manual status confirmation', async ({
  page,
}) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const setting = '/api/v1/settings/application.reminders';
  const read = async () => (await page.request.get(setting)).json();
  const initial = await read();
  const now = Date.now();
  const create = await page.request.post('/api/v1/applications/quick', {
    headers,
    data: {
      title: 'Synthetic reminder ' + now,
      company: 'Synthetic reminder company',
      description: 'Example',
      url: 'https://example.com/reminder/' + now,
      submission: { submittedAt: new Date(now - 10 * 86400000).toISOString(), resumeId: null },
    },
  });
  expect(create.status()).toBe(201);
  const { id } = await create.json();
  const path = '/applications/' + id;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  try {
    await page.goto(path);
    await expect(button('Dismiss follow-up')).toBeVisible();
    await expect(button('Mark as no response')).toHaveCount(0);
    await button('Dismiss follow-up').click();
    await expect(button('Dismiss follow-up')).toHaveCount(0);
    await page.goto('/settings');
    await page.getByLabel('Follow up after (days)').fill('3');
    await page.getByLabel('Suggest no response after (days)').fill('8');
    await button('Save reminder periods').click();
    await expect(page.getByText('Reminder periods saved.')).toBeVisible();
    await page.goto('/today');
    await expect(
      page
        .getByRole('link', { name: 'Synthetic reminder company · Synthetic reminder ' + now })
        .first(),
    ).toBeVisible();
    await page.goto(path);
    await expect(button('Mark as no response')).toBeVisible();
    await expect(button('Dismiss follow-up')).toHaveCount(0);
    await expect(page.getByLabel('New status')).toHaveValue('applied');
    await page.screenshot({ path: 'test-results/reminders-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await button('Mark as no response').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/reminders-phone.png' });
    page.once('dialog', (d) => void d.dismiss());
    await button('Mark as no response').click();
    await expect(page.getByLabel('New status')).toHaveValue('applied');
    page.once('dialog', (d) => void d.accept());
    await button('Mark as no response').click();
    await expect(page.getByLabel('New status')).toHaveValue('no_response');
    await expect(page.getByRole('heading', { name: 'Application reminders' })).toHaveCount(0);
  } finally {
    const { version } = await read();
    expect(
      (await page.request.put(setting, { headers, data: { version, value: initial.value } })).ok(),
    ).toBeTruthy();
  }
});
