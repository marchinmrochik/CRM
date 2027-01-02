import type { Page } from '@playwright/test';
import { messages, translate, type Locale } from '../../apps/web/lib/translations';
import { openTab, respond, test, expect } from './fixtures';

const run = Date.now();
const local = (days: number) => {
  const day = new Date(Date.now() + days * 86400000);
  return new Date(day.getTime() - day.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
/** Errors of the page itself: a person would see a broken screen without any message. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`page: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}
/** English texts of the interface that are visible although another language is chosen. */
async function untranslated(page: Page, locale: Locale) {
  const english = new Set(
    messages.map(([en]) => en).filter((en) => translate(locale, en) !== en && /[a-z]/.test(en)),
  );
  const texts = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement, textContent } = walker.currentNode;
      if (parentElement?.checkVisibility() && !parentElement.closest('[lang="en"], script, style'))
        found.push((textContent ?? '').trim());
    }
    return found;
  });
  // A language is named in that language.
  return texts.filter((text) => text !== 'English' && english.has(text));
}

test('a pasted vacancy becomes an application, a resume, a prepared interview and statistics', async ({
  page,
}) => {
  test.setTimeout(240000);
  const problems = watch(page);
  const company = `Journey Company ${run}`;
  const title = 'Senior Vue Engineer';
  await test.step('AI is chosen in Settings', async () => {
    await page.goto('/settings/ai');
    const all = page.getByRole('group', { name: 'All tasks', exact: true });
    await all.getByLabel('Provider', { exact: true }).selectOption('Test provider');
    await page.getByRole('button', { name: 'Save AI settings' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
  });
  await test.step('the profile has a confirmed fact', async () => {
    await page.goto('/resume/profile');
    await page.getByLabel('Full name').fill('Alex Morgan');
    await page
      .getByRole('group', { name: 'Add fact' })
      .getByRole('button', { name: 'Skills', exact: true })
      .click();
    const fact = page.locator('.resume-fact').last();
    await fact.getByRole('textbox').first().fill(`Front end ${run}`);
    await fact.getByRole('textbox').last().fill('Vue, React');
    await fact.getByLabel('I confirm this fact is accurate').check();
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByRole('button', { name: 'Save profile' })).toBeEnabled();
    await expect(page.getByText(/^Revision \d+$/)).toBeVisible();
  });
  await test.step('the vacancy is pasted and AI fills the fields', async () => {
    await page.goto('/today');
    await page.getByRole('button', { name: 'Quick add', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Vacancy link').fill(`https://example.com/journey/${run}`);
    await dialog
      .getByLabel('Full job description')
      .fill(
        `Title: ${title}\nCompany: ${company}\nRequired: Permit\nLevel: Senior\nLocation: Remote\nVue React 4500 EUR/month`,
      );
    await dialog.getByRole('button', { name: 'Send text to AI and suggest fields' }).click();
    await expect(dialog.getByLabel('Role title · Suggested by AI')).toHaveValue(title, {
      timeout: 30000,
    });
    await dialog.getByRole('button', { name: 'Save and prepare with AI' }).click();
    await expect(page).toHaveURL(/\/applications\/[^/]+\?tab=documents$/);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
  });
  const application = new URL(page.url()).pathname;
  await test.step('the resume and the letter are checked once and the PDF attaches itself', async () => {
    await expect(page.getByRole('heading', { name: 'Suggested resume' })).toBeVisible({
      timeout: 30000,
    });
    const letter = page.getByLabel('Letter text');
    await expect(letter).toHaveValue(/interested/, { timeout: 30000 });
    await page.screenshot({ path: 'test-results/screens/packet.png', fullPage: true });
    await page.getByLabel(/^I checked the resume and the letter/).check();
    await page.getByRole('button', { name: 'Approve and make the PDF' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible({
      timeout: 30000,
    });
    await expect(page.getByRole('link', { name: 'Published version 1' })).toBeVisible();
    await expect(page.locator('.cover-letter')).toContainText('interested');
  });
  await test.step('the application is sent and an interview is scheduled', async () => {
    await page.screenshot({ path: 'test-results/screens/ready.png', fullPage: true });
    await page.getByRole('button', { name: 'Mark as sent' }).click();
    await expect(page.getByRole('heading', { name: 'Submitted document' })).toBeVisible();
    await openTab(page, 'Overview');
    await page.getByLabel('New status').selectOption('interview');
    await page.getByLabel('Interview type').selectOption('technical');
    await page.getByLabel('Scheduled date').fill(local(5));
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText('Status now: Interview')).toBeVisible();
    await openTab(page, 'Interviews');
    await expect(page.getByText('Technical interview')).toBeVisible();
    await openTab(page, 'Notes and history');
    await expect(page.getByText('Saved → Applied')).toBeVisible();
    await expect(page.getByText('Applied → Interview')).toBeVisible();
  });
  await test.step('the vacancy gives topics, questions and a plan', async () => {
    await page.goto('/preparation/topics');
    await page
      .getByLabel('Take topics from a saved vacancy')
      .selectOption({ label: `${title} · ${company}` });
    await expect(page.getByText(/Found and selected:.*Vue/)).toBeVisible();
    await page.getByRole('button', { name: 'Save choice' }).click();
    await page.goto('/preparation/generate');
    await page.getByLabel('New questions for each topic').fill('2');
    await page.getByRole('button', { name: 'Prepare questions' }).click();
    await page.getByRole('link', { name: /Check drafts/ }).click({ timeout: 30000 });
    await page.getByLabel('Select all on this page').check();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByLabel('Select all on this page')).toBeHidden();
    await page.goto('/preparation/plan');
    await page.getByLabel('Be ready by').fill(local(6).slice(0, 10));
    // Enough for new questions on a day when other scenarios have studied already.
    await page.getByLabel('Minutes a day').fill('240');
    await page.getByLabel('How many questions to learn').fill('60');
    await page.getByRole('button', { name: /Make a plan|Save plan/ }).click();
    await page.goto('/today');
    await page.getByRole('link', { name: /Start studying|Continue studying/ }).click();
    await page.getByLabel('Your answer (optional)').fill('A strong answer');
    await page.getByRole('button', { name: 'Check with AI' }).click();
    await expect(page.getByText(/AI suggests:/)).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await expect(page.getByText('Recorded. Next repetition:')).toBeVisible();
  });
  await test.step('a mock interview for the vacancy and a page for the real one', async () => {
    await page.goto('/preparation/interview');
    await page.getByLabel('Vacancy (optional)').selectOption({ label: `${title} · ${company}` });
    await page.getByLabel('Length').selectOption({ index: 0 });
    await page.getByRole('button', { name: 'Start interview' }).click();
    await page.getByLabel('Your answer').fill('A strong answer', { timeout: 20000 });
    await page.getByRole('button', { name: 'Send answer' }).click();
    await expect(page.getByText('Question 2 of 5')).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Finish interview' }).click();
    await respond(page, 'yes');
    await page.getByRole('button', { name: 'Review with AI' }).click();
    await expect(page.getByText('Prepared summary of the test provider.')).toBeVisible({
      timeout: 20000,
    });
    await page.goto(application + '?tab=interviews');
    await page.getByRole('link', { name: 'Before the interview' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Vue' })).toBeVisible();
  });
  await test.step('statistics follow the statuses by themselves', async () => {
    await page.goto('/applications/statistics');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: company }).last()).toContainText(
      'Interview',
    );
    await page.screenshot({ path: 'test-results/screens/journey-statistics.png', fullPage: true });
  });
  expect(problems).toEqual([]);
});

test('the same path works by hand in Russian on a narrow screen', async ({ page }) => {
  test.setTimeout(240000);
  const problems = watch(page);
  const t = (text: string, values = {}) => translate('ru', text, values);
  const english: string[] = [];
  const look = async () => {
    await page.waitForLoadState('networkidle');
    english.push(...(await untranslated(page, 'ru')).map((text) => `${page.url()}: ${text}`));
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > 390) english.push(`${page.url()} is ${width} px wide`);
  };
  await page.goto('/settings/ai');
  const all = page.getByRole('group', { name: 'All tasks', exact: true });
  await all.getByLabel('Provider', { exact: true }).selectOption('No AI');
  await page.getByRole('button', { name: 'Save AI settings' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByTestId('language-switch').first().selectOption('ru');
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await page.goto('/today');
    await page.getByRole('button', { name: t('Quick add'), exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(t('Vacancy link')).fill(`https://example.com/manual/${run}`);
    await dialog.getByLabel(t('Full job description')).fill('Требования:\n- Знание Git');
    await dialog.getByLabel(t('Company name')).fill(`Пример ${run}`);
    await dialog.getByLabel(t('Role title')).fill('Разработчик');
    await look();
    await dialog.getByRole('button', { name: t('Save for later') }).click();
    await dialog.getByRole('link', { name: t('Open application') }).click();
    await expect(page.getByRole('heading', { name: 'Разработчик' })).toBeVisible();
    await look();
    const application = page.url();
    const tabs = ['documents', 'interviews', 'vacancy', 'history'].map((tab) => '?tab=' + tab);
    for (const path of [...tabs, '/prepare', '/debrief']) {
      await page.goto(application + path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await look();
    }
    for (const path of [
      '/today',
      '/demo',
      '/applications',
      '/applications/feed',
      '/applications/statistics',
      '/resume',
      '/resume/profile',
      '/preparation',
      '/preparation/topics',
      '/preparation/plan',
      '/preparation/session',
      '/preparation/interview',
      '/preparation/english',
      '/preparation/english/practice?card=personal.introduction',
      '/preparation/english/practice/voice?card=personal.introduction',
      '/preparation/questions',
      '/preparation/questions/new',
      '/preparation/generate',
      '/preparation/import',
      '/settings',
      '/settings/ai',
      '/settings/browser',
      '/settings/topics',
      '/settings/voice',
      '/settings/data',
      '/settings/system',
    ]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await look();
    }
  } finally {
    await page.goto('/today');
    await page.getByTestId('language-switch').first().selectOption('en');
  }
  expect(english).toEqual([]);
  expect(problems).toEqual([]);
});
