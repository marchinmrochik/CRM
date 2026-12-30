import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('a mock interview runs with AI, survives a reload and gives a review to study', async ({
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
  const { technologies } = await read('preparation/catalog');
  const azure = technologies.find((item: { key: string }) => item.key === 'azure').id;
  const choice = await read('preparation/study');
  await page.request.put(root + 'preparation/study', {
    headers,
    data: {
      version: choice.version,
      language: 'en',
      topics: [{ technologyId: azure, level: 'senior' }],
    },
  });
  await route({ all: { provider: 'fake' } });
  try {
    await page.goto('/preparation');
    await page.getByRole('link', { name: 'Mock interview' }).click();
    await expect(page.getByRole('heading', { name: 'Mock interview' })).toBeVisible();
    await page.getByLabel('Add topic').selectOption({ label: 'Git' });
    await page.getByLabel('Length').selectOption({ label: '5 questions, up to 15 min' });
    await page.getByRole('button', { name: 'Start interview' }).click();
    const question = page.locator('.study-question h2');
    await expect(question).toHaveText(/What matters in Azure/, { timeout: 20000 });
    await expect(page.getByText('Key points')).toHaveCount(0);

    await page.getByLabel('Your answer').fill('I has a strong answer');
    await page.getByRole('button', { name: 'Send answer' }).click();
    await expect(question).toHaveText(/What matters in Git/, { timeout: 20000 });
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.reload();
    await expect(page.getByText('The interview is paused')).toBeVisible();
    await page.getByRole('button', { name: 'Continue interview' }).click();
    await page.getByRole('button', { name: 'I do not know' }).click();
    await expect(question).toHaveText(/\(3 of 5\)/, { timeout: 20000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'test-results/screens/mock-phone.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Finish interview' }).click();

    await page.getByRole('button', { name: 'Review with AI' }).click();
    await expect(page.getByText('Prepared summary of the test provider.')).toBeVisible({
      timeout: 20000,
    });
    await expect(page.locator('.mock-turns > li')).toHaveCount(2);
    await expect(page.getByText('Missed', { exact: true })).toHaveCount(2);
    await page.getByRole('button', { name: 'Check my English' }).click();
    await expect(page.getByText('I have a strong answer')).toBeVisible({ timeout: 20000 });
    // The technical grade stays as it was.
    await expect(page.locator('.mock-turns > li').first()).toContainText('Good');
    await page.screenshot({ path: 'test-results/screens/mock-review.png', fullPage: true });
    await page.getByRole('button', { name: 'Add chosen questions to study: 1' }).click();
    await expect(page.getByText('Added to your questions: 1.')).toBeVisible();
    await expect(page.getByText('Not among the topics')).toBeVisible();

    await page.getByRole('link', { name: 'Mock interview' }).click();
    const past = page.locator('.topic-list li').filter({ hasText: 'Azure, Git' });
    await expect(past).toContainText('Answered: 2');
    await past.getByRole('link').click();
    await expect(page.getByText('Prepared summary of the test provider.')).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Delete this interview' }).click();
    await expect(page).toHaveURL('/preparation/interview');
    await expect(past).toHaveCount(0);
  } finally {
    await route(initial.value);
  }
});
