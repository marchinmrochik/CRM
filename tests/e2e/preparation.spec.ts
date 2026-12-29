import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const run = Date.now();
const record = (wording: string, change: object = {}) => ({
  technology: 'python',
  level: 'junior',
  language: 'en',
  wordings: [`${wording} ${run}`],
  keyPoints: ['The main idea'],
  ...change,
});
const file = (questions: unknown[]) => ({
  name: 'questions.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ format: 'jobhunt-questions', version: 1, questions })),
});
const section = (page: Page) => page.getByRole('navigation', { name: 'Preparation' });
const row = (page: Page, text: string) =>
  page.locator('.question-list > li').filter({ hasText: text });

test('the owner adds a technology and combines topics of two directions', async ({ page }) => {
  const name = `Elixir ${run}`;
  await page.goto('/settings/topics');
  const backend = page.locator('.topic-group').filter({ hasText: 'Backend' });
  await backend.locator('summary').click();
  await backend.getByRole('button', { name: 'Add technology' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Backend')).toBeChecked();
  await dialog.getByLabel('Name: English').fill(name);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(backend).toContainText(name);
  await backend.getByRole('button', { name: 'Hide: PHP' }).click();
  await expect(backend.getByRole('button', { name: 'Show: PHP' })).toBeVisible();
  await backend.getByRole('button', { name: `Move up: ${name}` }).click();
  await expect(backend.locator('li').last()).toContainText('PHP');

  await page.goto('/preparation');
  await page.getByRole('link', { name: 'Choose topics' }).click();
  await expect(page.getByRole('checkbox', { name })).toBeHidden();
  await page.getByRole('checkbox', { name: 'Backend' }).check();
  await page.getByRole('checkbox', { name: 'Frontend' }).check();
  await expect(page.getByRole('checkbox', { name: 'PHP' })).toBeHidden();
  await page.getByRole('checkbox', { name, exact: true }).check();
  await page.getByLabel(`Level: ${name}`).selectOption('senior');
  await page.getByRole('checkbox', { name: 'React', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Git', exact: true }).check();
  await page.getByLabel('Level: Git').selectOption('junior');
  await expect(page.getByText('Topics chosen: 3')).toBeVisible();
  await page.getByRole('button', { name: 'Save choice' }).click();
  await expect(page).toHaveURL('/preparation');
  const topics = page.locator('.topic-list li');
  await expect(topics.filter({ hasText: name })).toContainText('Senior');
  await expect(topics.filter({ hasText: 'React' })).toContainText('Middle');
  await expect(topics.filter({ hasText: 'Git' })).toContainText('Junior');
  await expect(page.getByRole('heading', { name: 'Add questions' })).toBeVisible();

  await page.goto('/preparation/questions/new');
  await page.getByLabel('Topic').selectOption({ label: name });
  await page.getByLabel('Level').selectOption('junior');
  await page.getByLabel('Question text').fill(`What is a process ${run}?`);
  await page.getByLabel('Key points of a good answer').fill('A light unit of work');
  await page.getByRole('button', { name: 'Save question' }).click();
  await expect(row(page, `What is a process ${run}?`)).toBeVisible();
  await section(page).getByRole('link', { name: 'Overview' }).click();
  await topics
    .filter({ hasText: name })
    .getByRole('link', { name: 'Saved in another language or level: 1' })
    .click();
  await expect(row(page, `What is a process ${run}?`)).toBeVisible();

  await section(page).getByRole('link', { name: 'What to study' }).click();
  await expect(page.getByLabel(`Level: ${name}`)).toHaveValue('senior');
  page.once('dialog', (question) => void question.dismiss());
  await page.getByRole('checkbox', { name: 'Vue', exact: true }).check();
  await section(page).getByRole('link', { name: 'Overview' }).click();
  await expect(page).toHaveURL('/preparation/topics');
  await expect(page.getByRole('checkbox', { name: 'Vue', exact: true })).toBeChecked();

  await page.getByRole('checkbox', { name: 'Vue', exact: true }).uncheck();
  await page.goto('/settings/topics');
  await backend.locator('summary').click();
  let warning = '';
  page.once('dialog', (question) => {
    warning = question.message();
    void question.dismiss();
  });
  await backend.getByRole('button', { name: `Delete: ${name}` }).click();
  expect(warning).toContain('disappears from your topics');
});
test('a question is written, edited, approved and deleted', async ({ page }) => {
  const text = `What is a closure ${run}?`;
  await page.goto('/preparation/questions/new');
  await page.getByLabel('Topic').selectOption({ label: 'JavaScript' });
  await page.getByLabel('Question text').fill(text);
  await page.getByRole('button', { name: 'Add another wording' }).click();
  await page.getByLabel('Wording 2', { exact: true }).fill(`Explain closures ${run}`);
  await page.getByRole('button', { name: 'Add another wording' }).click();
  await page.getByLabel('Wording 3', { exact: true }).fill(` what is a CLOSURE ${run}? `);
  await expect(page.getByRole('button', { name: 'Add another wording' })).toBeHidden();
  await page.getByLabel('Key points of a good answer').fill('A function\nIts scope');
  await page.getByLabel('Approved').uncheck();
  await page.getByRole('button', { name: 'Save question' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Question text');
  await page.getByRole('button', { name: 'Remove wording 3' }).click();
  await page.getByRole('button', { name: 'Save question' }).click();
  await expect(page).toHaveURL('/preparation/questions?language=en');

  await page.getByLabel('Search questions').fill(String(run));
  await page.getByLabel('State').selectOption('draft');
  await expect(row(page, text)).toContainText('Draft');
  await row(page, text).getByText('Key points').click();
  await expect(row(page, text)).toContainText('Its scope');
  await row(page, text).getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('No questions here')).toBeVisible();
  await page.getByLabel('State').selectOption('approved');
  await row(page, text).getByRole('link').click();

  await expect(page.getByLabel('Approved')).toBeChecked();
  await expect(page.getByLabel('Wording 2', { exact: true })).toHaveValue(
    `Explain closures ${run}`,
  );
  await page.getByLabel('Source link (optional)').fill('https://example.com/closure');
  await page.getByRole('button', { name: 'Save question' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Source link (optional)')).toHaveValue(
    'https://example.com/closure',
  );
  await page.goBack();
  await expect(page.getByLabel('State')).toHaveValue('approved');
  await expect(page.getByLabel('Search questions')).toHaveValue(String(run));
  await row(page, text).getByRole('link').click();
  page.once('dialog', (question) => void question.accept());
  await page.getByRole('button', { name: 'Delete question' }).click();
  await expect(page).toHaveURL('/preparation/questions');
  await page.getByLabel('Search questions').fill(text);
  await expect(page.getByText('No questions here')).toBeVisible();
});
test('a file is previewed, imported with consent and exported again', async ({ page }) => {
  await page.goto('/preparation/import');
  const input = page.getByLabel('JSON file with questions');
  await input.setInputFiles({ ...file([]), buffer: Buffer.from('{') });
  await expect(page.getByRole('main').getByRole('alert')).toContainText('not valid JSON');

  const drafts = Array.from({ length: 51 }, (_, index) => record(`Draft ${index}`));
  await input.setInputFiles(
    file([
      ...drafts,
      record('Four wordings', { wordings: ['One', 'Two', 'Three', 'Four'] }),
      record('Unknown topic', { technology: 'cobol' }),
      record('Draft 0'),
    ]),
  );
  await expect(page.getByText('New: 51 · Repeated: 1 · With errors: 2')).toBeVisible();
  const problems = page.locator('.import-records').first().locator('li');
  await expect(problems).toHaveCount(3);
  await expect(problems.nth(0)).toContainText('Question 52');
  await expect(problems.nth(0)).toContainText('one to three different wordings');
  await expect(problems.nth(1)).toContainText('Use a technology key');
  const save = page.getByRole('button', { name: 'Import questions: 51' });
  await expect(save).toBeDisabled();
  await page.getByLabel('leave out the others').check();
  await save.click();
  await expect(page.getByText('Questions imported: 51. Left out: 3.')).toBeVisible();

  await page.getByRole('link', { name: 'Open questions' }).click();
  await page.getByLabel('Search questions').fill(String(run));
  await page.getByLabel('Topic').selectOption({ label: 'Python' });
  await expect(page.getByText('Questions: 51 · Page 1')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export this list ↓' }).click();
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(exported.questions).toHaveLength(51);
  expect(exported.questions[0]).toMatchObject({ technology: 'python', state: 'draft' });

  await page.getByLabel('Select all on this page').check();
  await page.getByRole('button', { name: 'Select all matching questions: 51' }).click();
  await expect(page.getByText('Selected: 51')).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(row(page, 'Approved')).toHaveCount(50);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(row(page, 'Approved')).toHaveCount(1);
  await page.getByLabel('Select all on this page').check();
  page.once('dialog', (question) => void question.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Questions: 50 · Page 1')).toBeVisible();
});
