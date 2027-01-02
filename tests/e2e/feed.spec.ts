import { expect, test } from './fixtures';

// The feed of a test run holds four invented vacancies and never asks the real site.
test('the feed is off until it is turned on, and every vacancy gets a decision', async ({
  page,
}) => {
  await page.goto('/applications/feed');
  const toggle = page.getByRole('checkbox', { name: /Look for new vacancies/ });
  await expect(toggle).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Check now' })).toHaveCount(0);
  await toggle.check();
  await page.getByRole('checkbox', { name: 'Only with remote work' }).check();
  await page.getByLabel('Never with these words in the text').fill('casino');
  await page.getByRole('button', { name: 'Save the rules' }).click();
  await expect(page.getByText(/read 4, new 2, known already 0/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/not remote: 1, with your stop words: 1/)).toBeVisible();

  const first = page.getByRole('article').filter({ hasText: 'Blue Harbor Labs' });
  await expect(first).toContainText('$4500–5500');
  await expect(first).toContainText('Named in the text: ');
  await expect(first.getByRole('link', { name: 'Open on DOU' })).toHaveAttribute(
    'href',
    'https://jobs.dou.ua/companies/example/vacancies/900001/',
  );
  await page.goto('/today');
  await page.getByRole('link', { name: 'New vacancies to look through: 2' }).click();
  await first.getByRole('button', { name: 'Take it' }).click();
  await expect(page.getByText('Saved: Senior Full Stack Developer.')).toBeVisible();

  const second = page.getByRole('article').filter({ hasText: 'Paper Kite, Inc.' });
  await second.getByText('Pass', { exact: true }).click();
  await second.getByRole('button', { name: 'Other technologies' }).click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByText('Shown 2, taken 1. Passed by: Other technologies 1.')).toBeVisible();
  await page.getByText('Passed by lately').click();
  await page.getByRole('button', { name: 'Return' }).click();
  await expect(second).toBeVisible();

  await page.getByRole('link', { name: 'Open and prepare the application' }).click();
  await expect(page.getByRole('heading', { name: 'Senior Full Stack Developer' })).toBeVisible();
  await page.goto('/applications/feed');
  await page.getByText('What to look for').click();
  await toggle.uncheck();
  await page.getByRole('button', { name: 'Save the rules' }).click();
  await expect(page.getByRole('button', { name: 'Check now' })).toHaveCount(0);
  await page.goto('/today');
  await expect(page.getByRole('link', { name: /New vacancies to look through/ })).toHaveCount(0);
});
