import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('providers are chosen without a restart, checked by a click and explained', async ({
  page,
}) => {
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const initial = await read('settings/ai.routing');
  const save = page.getByRole('button', { name: 'Save AI settings' });
  try {
    await page.goto('/settings');
    await page.getByRole('link', { name: 'AI', exact: true }).click();
    const claude = page.locator('.speech-models > li').filter({ hasText: 'Claude Code' });
    await expect(claude.getByText('Not installed')).toBeVisible();
    await expect(claude.getByText('irm https://claude.ai/install.ps1 | iex')).toBeVisible();
    await expect(claude.getByText(/Requests go to Anthropic/)).toBeVisible();
    // The key itself is never a part of the answer.
    expect(JSON.stringify(await read('ai'))).not.toMatch(/sk-|key"/i);

    await claude.getByRole('button', { name: /Check connection/ }).click();
    await expect
      .poll(async () => (await read('ai')).providers[0].check?.status, { timeout: 20000 })
      .toBe('failed');
    await expect(claude.getByText('Not installed')).toBeVisible();
    const fake = page.locator('.speech-models > li').filter({ hasText: 'Test provider' });
    await fake.getByRole('button', { name: /Check connection/ }).click();
    await expect(fake.getByText(/The connection worked/)).toBeVisible({ timeout: 20000 });

    const all = page.getByRole('group', { name: 'All tasks', exact: true });
    await all.getByLabel('Provider', { exact: true }).selectOption('Test provider');
    await all.getByLabel('Second provider').selectOption('Codex');
    await page.getByText(/Different choice for some tasks/).click();
    const letter = page.getByRole('group', { name: 'Cover letter' });
    await letter.getByLabel('Same as for all tasks').uncheck();
    await letter.getByLabel('Provider', { exact: true }).selectOption('No AI');
    await save.click();
    await expect(page.getByText('Saved.')).toBeVisible();
    await page.screenshot({ path: 'test-results/screens/ai-settings.png', fullPage: true });
    const { value } = await read('settings/ai.routing');
    expect(value).toMatchObject({
      fallbackRule: 'ask',
      all: { provider: 'fake', fallback: { provider: 'codex-cli', model: '' } },
      tasks: { 'letter.draft': { provider: 'none' } },
    });
    await expect
      .poll(async () => {
        const tasks = await read('ai/tasks');
        return [tasks['letter.draft'].state, tasks['english.review'].state];
      })
      .toEqual(['off', 'ready']);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByText('Different choice for some tasks: 1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.screenshot({ path: 'test-results/screens/ai-settings-phone.png' });
  } finally {
    const { version } = await read('settings/ai.routing');
    await page.request.put(root + 'settings/ai.routing', {
      headers,
      data: { version, value: initial.value },
    });
  }
});
