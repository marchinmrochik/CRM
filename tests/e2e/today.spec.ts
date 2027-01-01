import { respond, test, expect } from './fixtures';
test('Today combines work for one application and refreshes after each action', async ({
  page,
}) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const post = async (path: string, data: unknown) => {
    const result = await page.request.post('/api/v1/' + path, { headers, data });
    expect(result.ok()).toBeTruthy();
    return result.json();
  };
  const now = Date.now();
  const title = 'Today engineer ' + now;
  const { id } = await post('applications/quick', {
    title,
    company: 'Synthetic Today',
    description: 'Test workload',
    url: 'https://example.com/today/' + now,
    submission: { submittedAt: new Date(now - 22 * 86400000).toISOString(), resumeId: null },
  });
  const path = 'applications/' + id;
  await post(path + '/actions', {
    title: 'Follow up today',
    dueAt: new Date(now - 3600000).toISOString(),
  });
  await post(path + '/interviews', {
    type: 'technical',
    scheduledAt: new Date(now + 86400000).toISOString(),
    timezone: 'UTC',
  });
  await page.goto('/today');
  const card = page.locator('.focus-card').filter({ hasText: title });
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Technical interview')).toBeVisible();
  await expect(card.getByText('Follow up today')).toBeVisible();
  const button = (name: string) => card.getByRole('button', { name, exact: true });
  await expect(button('Mark as no response')).toBeVisible();
  await page.screenshot({ path: 'test-results/today-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/today-phone.png' });
  await button('Complete').click();
  await expect(card.getByText('Follow up today')).toHaveCount(0);
  await expect(card).toHaveCount(1);
  await button('Completed').click();
  await respond(page, 'yes');
  await expect(card.getByText('Technical interview')).toHaveCount(0);
  await button('Record reply').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /They wrote back/ })
    .click();
  await expect(card).toHaveCount(0);
  const saved = await (await page.request.get('/api/v1/' + path)).json();
  expect(saved.actions[0].completedAt).toBeTruthy();
  expect(saved.interviews[0].status).toBe('completed');
  expect(saved.status).toBe('responded');
});
