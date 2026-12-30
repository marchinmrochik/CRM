import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('English is practised without AI and with it, and a mistake becomes a card', async ({
  page,
}) => {
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const route = async (value: object) => {
    const { version } = await read('settings/ai.routing');
    const response = await page.request.put(root + 'settings/ai.routing', {
      headers,
      data: { version, value },
    });
    expect(response.ok()).toBe(true);
  };
  const initial = await read('settings/ai.routing');
  await route({ all: { provider: 'none' } });
  try {
    await page.goto('/preparation');
    await page.getByRole('link', { name: 'English', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Recruiter call' })).toBeVisible();
    await expect(page.getByText('counter', { exact: false })).toHaveCount(0);
    await page.getByLabel('Your level of English').selectOption('C1');
    await expect(page.getByRole('link', { name: /makes you a better offer/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/screens/english.png', fullPage: true });

    await page.getByLabel('Question or phrase in English').fill('Describe your last release.');
    await page.getByLabel(/What to mention, one point/).fill('Date\nRisk');
    await page.getByRole('button', { name: 'Add card' }).click();
    await expect(page.getByText('Card added.')).toBeVisible();
    await page.getByRole('link', { name: 'Describe your last release.' }).click();
    await page.getByText('What to mention').click();
    await expect(page.getByText('Risk')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check my English' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Good' }).click();
    await expect(page.getByText(/Next repetition:/)).toBeVisible();
    await expect(page.locator('.study-question h2')).toHaveText('Tell me about yourself.');

    await route({ all: { provider: 'fake' } });
    await page.reload();
    const answer = page.getByLabel('Your answer in English');
    await answer.fill('I has ten years of experience.');
    await page.getByRole('button', { name: 'Check my English' }).click();
    await expect(page.getByText('I have ten years of experience.')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.mistakes li')).toHaveCount(1);
    await expect(page.getByText(/Pronunciation is not graded/)).toBeVisible();
    await page.reload();
    await expect(answer).toHaveValue('I has ten years of experience.');
    await page.getByRole('checkbox', { name: /I has/ }).check();
    await page.getByRole('button', { name: 'Make cards of the marked mistakes' }).click();
    await expect(page.getByText('New cards: 1. Already there: 0.')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'test-results/screens/english-phone.png', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'Hard' }).click();
    await expect(page.getByText(/Next repetition:/)).toBeVisible();
    await page.getByRole('link', { name: 'Back to English' }).click();
    const mistakes = page.locator('section').filter({ hasText: 'My mistakes' });
    await expect(mistakes.getByRole('link', { name: /I has/ })).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await mistakes.getByRole('button', { name: /Delete card/ }).click();
    await expect(mistakes).toHaveCount(0);

    const voice = await page.request.get('/preparation/english/practice/voice');
    expect(voice.headers()['permissions-policy']).toContain('microphone=(self)');
  } finally {
    await route(initial.value);
  }
});
