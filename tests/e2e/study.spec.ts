import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const run = Date.now();
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };
const role = `Senior Flutter Developer ${run}`;
const wordings = [`What is a widget ${run}?`, `Describe a widget ${run}`];
const study = async (page: Page, answer: string, grade: string) => {
  await page.getByLabel('Your answer (optional)').fill(answer);
  await page.getByRole('button', { name: 'Show key points' }).click();
  await expect(page.getByRole('heading', { name: 'Key points' })).toBeFocused();
  await page.getByRole('button', { name: grade }).click();
};

test('a vacancy becomes a plan and the questions of today are studied once', async ({
  page,
  context,
}) => {
  const send = async (path: string, data: object) => {
    const response = await page.request.post(`/api/v1/${path}`, { headers, data });
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const choice = await (await page.request.get('/api/v1/preparation/study')).json();
  const cleared = await page.request.put('/api/v1/preparation/study', {
    headers,
    data: { version: choice.version, language: 'en', topics: [] },
  });
  expect(cleared.ok()).toBe(true);
  const catalog = await (await page.request.get('/api/v1/preparation/catalog')).json();
  const { id: technologyId } = catalog.technologies.find(
    (item: { key: string }) => item.key === 'flutter',
  );
  for (const texts of [wordings, [`What is a stream ${run}?`], [`What is an isolate ${run}?`]])
    await send('preparation/questions', {
      technologyId,
      level: 'senior',
      language: 'en',
      state: 'approved',
      wordings: texts,
      keyPoints: ['The main idea', 'An example'],
    });
  const company = await send('companies', { name: `Study company ${run}` });
  await send('vacancies', {
    companyId: company.id,
    title: role,
    description: 'Flutter applications.',
  });

  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByText('Study today')).toBeHidden();

  await page.goto('/preparation/topics');
  await page
    .getByLabel('Take topics from a saved vacancy')
    .selectOption({ label: `${role} · Study company ${run}` });
  await expect(page.getByText('Found and selected: Flutter.')).toBeVisible();
  await expect(page.getByLabel('Level: Flutter')).toHaveValue('senior');
  await page.getByRole('button', { name: 'Save choice' }).click();

  await page.getByRole('link', { name: 'Make a plan' }).click();
  await expect(page.getByLabel('How many questions to learn')).toHaveValue('3');
  await page.getByLabel('How many questions to learn').fill('120');
  await expect(page.getByText('The plan does not fit into your time.')).toBeVisible();
  await page.getByRole('button', { name: 'More minutes a day: 60' }).click();
  await expect(page.getByLabel('Minutes a day')).toHaveValue('60');
  await expect(page.getByText('New questions a day: 5')).toBeVisible();
  await expect(page.getByText('Then days for repetition: 6.')).toBeVisible();
  await expect(
    page.getByText('The plan fits into your time if you remember most answers.'),
  ).toBeVisible();
  const day = new Date();
  day.setDate(day.getDate() + 2);
  const pad = (value: number) => String(value).padStart(2, '0');
  await page
    .getByLabel('Be ready by')
    .fill(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
  await page.getByLabel('How many questions to learn').fill('4');
  await page.getByRole('button', { name: 'Make a plan' }).click();
  await expect(page).toHaveURL('/preparation');
  await expect(page.getByText('Questions missing from your plan: 1.')).toBeVisible();

  await page.goto('/today');
  await expect(page.getByRole('heading', { name: 'Questions for today: 3' })).toBeVisible();
  await page.getByRole('link', { name: 'Start studying' }).click();
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: wordings[0] })).toBeVisible();
  const second = await context.newPage();
  await second.goto('/preparation/session');
  await expect(second.getByRole('heading', { name: wordings[0] })).toBeVisible();

  await study(page, 'A part of the interface', 'Forgot');
  await expect(page.getByText('Recorded. Next repetition:')).toBeVisible();
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: `What is a stream ${run}?` })).toBeFocused();
  await study(second, '', 'Easy');
  await expect(second.getByText('This answer was already recorded')).toBeVisible();
  await expect(second.getByText('Question 2 of 3')).toBeVisible();
  await second.close();

  await study(page, '', 'Good');
  await expect(page.getByText('Question 3 of 3')).toBeVisible();
  await study(page, '', 'Easy');
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(page.getByText('Questions answered: 3')).toBeVisible();

  await page.getByRole('link', { name: 'Back to preparation' }).click();
  await expect(page.getByText('Learned: 3 of 4')).toBeVisible();
  const weak = page.locator('.panel').filter({ hasText: 'Weak questions' }).locator('li');
  await expect(weak).toHaveCount(1);
  await expect(weak).toContainText(wordings[0]);

  await page.getByRole('link', { name: 'Change plan' }).click();
  await page.getByRole('button', { name: 'Pause plan' }).click();
  await expect(page.getByText('Your plan is paused')).toBeVisible();
  await page.goto('/today');
  await page.getByRole('button', { name: 'Resume plan' }).click();
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
});
