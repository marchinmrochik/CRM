import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('AI prepares questions and checks an answer, and the owner decides', async ({ page }) => {
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const put = async (path: string, data: object) =>
    expect((await page.request.put(root + path, { headers, data })).ok(), path).toBe(true);
  const route = async (value: object) => {
    const { version } = await read('settings/ai.routing');
    await put('settings/ai.routing', { version, value });
  };
  const initial = await read('settings/ai.routing');
  const { technologies } = await read('preparation/catalog');
  const { id: technologyId } = technologies.find(
    (item: { key: string }) => item.key === 'terraform',
  );
  const choice = await read('preparation/study');
  await put('preparation/study', {
    version: choice.version,
    language: 'en',
    topics: [{ technologyId, level: 'junior' }],
  });
  try {
    await page.goto('/preparation/generate');
    await expect(page.getByRole('link', { name: 'Import from a file' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Prepare questions' })).toHaveCount(0);

    await route({ all: { provider: 'fake' } });
    await page.reload();
    await page.getByLabel('New questions for each topic').fill('7');
    await expect(page.getByText('Requests to AI: about 2.')).toBeVisible();
    await page.getByRole('button', { name: 'Prepare questions' }).click();
    await expect(page.getByRole('heading', { name: 'New questions: 7' })).toBeVisible({
      timeout: 30000,
    });
    await page.getByRole('link', { name: 'Check drafts: 7' }).click();
    await expect(page.locator('.question-list > li')).toHaveCount(7);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    const ids = (await read(`preparation/questions?technologyId=${technologyId}&state=draft`))
      .items;
    const approved = await page.request.post(root + 'preparation/questions/bulk', {
      headers,
      data: { action: 'approve', target: { ids: ids.map((item: { id: string }) => item.id) } },
    });
    expect(approved.ok()).toBe(true);

    const { plan } = await read('preparation/plan');
    const target = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    await put('preparation/plan', {
      version: plan?.version ?? 0,
      targetDate: target,
      minutesPerDay: 30,
      minutesPerQuestion: 3,
      questions: 7,
      timezone: 'UTC',
    });
    await page.goto('/preparation/session');
    await expect(page.getByRole('button', { name: 'Check with AI' })).toBeDisabled();
    await page.getByLabel('Your answer (optional)').fill('My synthetic answer');
    await page.getByRole('button', { name: 'Check with AI' }).click();
    await expect(page.getByText('AI suggests: Hard')).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Missed', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Your answer (optional)')).toHaveValue('My synthetic answer');
    await expect(page.getByText('AI suggests: Hard')).toBeVisible();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await expect(page.getByText('Recorded. Next repetition:')).toBeVisible();

    // A question that was deleted meanwhile does not block the session.
    const { next } = await read('preparation/session');
    const removed = await page.request.delete(root + `preparation/questions/${next.id}`, {
      headers,
    });
    expect(removed.ok()).toBe(true);
    await page.getByRole('button', { name: 'Show key points' }).click();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(page.getByRole('button', { name: 'Show key points' })).toBeVisible();
  } finally {
    await route(initial.value);
  }
});
