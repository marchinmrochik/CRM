import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('a real interview is prepared on one page and written down afterwards', async ({ page }) => {
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const create = async (path: string, data: object) => {
    const response = await page.request.post(root + path, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const route = async (value: object) => {
    const { version } = await read('settings/ai.routing');
    await page.request.put(root + 'settings/ai.routing', { headers, data: { version, value } });
  };
  const initial = await read('settings/ai.routing');
  const company = await create('companies', { name: 'Real Interview Company' });
  const vacancy = await create('vacancies', {
    companyId: company.id,
    title: 'Senior Rust Engineer',
    description: 'Requirements:\n- Three years of Rust\n- Clear English\nWe offer:\n- Coffee',
  });
  const { id } = await create('applications', { vacancyId: vacancy.id });
  await create(`applications/${id}/interviews`, {
    type: 'technical',
    scheduledAt: new Date(Date.now() + 86400000).toISOString(),
    timezone: 'Europe/Kyiv',
  });
  await route({ all: { provider: 'none' } });
  try {
    await test.step('before', async () => {
      await page.goto(`/applications/${id}`);
      await page.getByRole('link', { name: 'Before the interview' }).click();
      const requirements = page.getByLabel('Main requirements, one per line');
      await expect(requirements).toHaveValue('Three years of Rust\nClear English');
      await expect(page.getByText('Europe/Kyiv')).toBeVisible();
      await requirements.fill('Three years of Rust\nOwnership and lifetimes');
      await page.getByLabel('Link to the call').fill('https://example.test/call');
      await page.getByLabel('Anything else to keep in mind').fill('Bring water');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(page.getByRole('link', { name: 'https://example.test/call' })).toBeVisible();
      await page.reload();
      await expect(requirements).toHaveValue('Three years of Rust\nOwnership and lifetimes');
      await page.screenshot({ path: 'test-results/screens/brief.png', fullPage: true });

      await page.setViewportSize({ width: 794, height: 1123 });
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('navigation').first()).toBeHidden();
      await expect(requirements).toBeHidden();
      await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
      await expect(page.getByRole('listitem').filter({ hasText: 'lifetimes' })).toBeVisible();
      await expect(page.locator('p.print-only', { hasText: 'Bring water' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        794,
      );
      await page.screenshot({ path: 'test-results/screens/brief-print.png', fullPage: true });
      await page.emulateMedia({ media: null });
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await test.step('after, by keyboard and without AI', async () => {
      await page.goto(`/applications/${id}`);
      await page.getByRole('link', { name: 'After the interview' }).click();
      const question = page.getByLabel('Question', { exact: true });
      await question.fill('How does rebase work in Git?');
      await question.press('Enter');
      await page.keyboard.type('It moves commits');
      await page.keyboard.press('Control+Enter');
      await expect(page.getByText('Saved questions: 1')).toBeVisible();
      await expect(question).toBeFocused();
      await page.keyboard.type('Why do you want to work here?');
      await page.keyboard.press('Control+Enter');
      await expect(page.locator('.asked > li')).toHaveCount(2);
      await expect(page.getByRole('button', { name: 'Review with AI' })).toHaveCount(0);
    });
    await test.step('with AI', async () => {
      await route({ all: { provider: 'fake' } });
      await page.reload();
      await page.getByRole('button', { name: 'Review with AI' }).click();
      const first = page.locator('.asked > li').first();
      await expect(first.getByText('Prepared comment.')).toBeVisible({ timeout: 20000 });
      await first.getByRole('button', { name: 'Add to my questions' }).click();
      await expect(first.getByLabel('Topic')).not.toHaveValue('');
      await expect(first.getByLabel(/Key points of a good answer/)).toHaveValue(
        'The main idea\nAn example',
      );
      await first.getByRole('button', { name: 'Save as a draft question' }).click();
      await expect(first.getByRole('link', { name: 'In your questions' })).toBeVisible();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: 'test-results/screens/debrief-phone.png', fullPage: true });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await test.step('nothing changes until a button is pressed', async () => {
      expect((await read(`applications/${id}`)).actions).toHaveLength(0);
      await page.getByLabel('Follow-up').fill('Write to the recruiter');
      await page.getByRole('button', { name: 'Plan the follow-up' }).click();
      await expect(page.getByText('Added to the next actions of the application.')).toBeVisible();
      const { actions, status } = await read(`applications/${id}`);
      expect(actions).toHaveLength(1);
      expect(status).toBe('draft');
    });
  } finally {
    // Other scenarios count the drafts.
    const { items } = await read(`applications/${id}/asked`);
    for (const { questionId } of items)
      if (questionId)
        await page.request.delete(root + `preparation/questions/${questionId}`, {
          headers,
          data: {},
        });
    await route(initial.value);
  }
});
