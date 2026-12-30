import { test, expect } from './fixtures';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Page } from '@playwright/test';
const headers = {
  Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
  'X-Jobhunt-Client': 'web',
};
const sections = [
  { path: '/today', name: 'Today' },
  { path: '/applications', name: 'Applications' },
  { path: '/resume', name: 'Resume' },
  { path: '/preparation', name: 'Preparation' },
  { path: '/settings', name: 'Settings' },
];
const pages = [
  { path: '/applications/vacancies', section: 'Applications', name: 'Vacancies' },
  { path: '/applications/companies', section: 'Applications', name: 'Companies' },
  { path: '/applications/statistics', section: 'Applications', name: 'Statistics' },
  { path: '/resume/profile', section: 'Resume', name: 'Profile' },
  { path: '/preparation/topics', section: 'Preparation', name: 'What to study' },
  { path: '/preparation/plan', section: 'Preparation', name: 'Study plan' },
  { path: '/preparation/questions', section: 'Preparation', name: 'Questions' },
  { path: '/preparation/import', section: 'Preparation', name: 'Import and export' },
  { path: '/settings/topics', section: 'Settings', name: 'Study topics' },
  { path: '/settings/data', section: 'Settings', name: 'Data' },
  { path: '/settings/system', section: 'Settings', name: 'System activity' },
];
const menu = (page: Page) => page.getByRole('navigation', { name: 'Sections' });
async function expectPage(page: Page, path: string, name: string, section = name) {
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(`${name} · Job Search OS`);
  await expect(menu(page).locator('[aria-current]')).toHaveText(new RegExp(`^${section}`));
}
async function createApplication(page: Page, title: string) {
  const post = async (path: string, data: object) =>
    (await page.request.post(`/api/v1/${path}`, { headers, data })).json();
  const company = await post('companies', { name: `Navigation Company ${Date.now()}` });
  const vacancy = await post('vacancies', {
    companyId: company.id,
    title,
    description: 'Synthetic vacancy.',
  });
  return post('applications', { vacancyId: vacancy.id });
}
test('every section opens by link, survives reload and follows Back and Forward', async ({
  page,
}) => {
  await page.goto('/');
  await expectPage(page, '/today', 'Today');
  for (const { path, name } of sections.slice(1)) {
    await menu(page).getByRole('link', { name, exact: true }).click();
    await expectPage(page, path, name);
  }
  for (const { path, name } of sections.slice(0, -1).reverse()) {
    await page.goBack();
    await expectPage(page, path, name);
  }
  for (const { path, name } of sections.slice(1)) {
    await page.goForward();
    await expectPage(page, path, name);
  }
  await page.reload();
  await expectPage(page, '/settings', 'Settings');
  for (const { path, name, section } of pages) {
    await page.goto(path);
    await expectPage(page, path, name, section);
    await expect(page.locator('.section-nav [aria-current="page"]')).toHaveText(name);
  }
  await page.getByTestId('language-switch').selectOption('uk');
  await expect(page).toHaveTitle('Стан системи · Job Search OS');
});
test('an opened application has its own address', async ({ page }) => {
  const title = `Navigation Engineer ${Date.now()}`;
  const { id } = await createApplication(page, title);
  const heading = page.getByRole('heading', { level: 1, name: title });
  await page.goto('/applications');
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL(`/applications/${id}`);
  await expect(page).toHaveTitle(new RegExp(title));
  await page.goBack();
  await expectPage(page, '/applications', 'Applications');
  await page.goForward();
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(heading).toBeVisible();
  await page.goto('/preparation');
  await page.goto(`/applications/${id}`);
  await expect(heading).toBeVisible();
});
test('unknown addresses and records show a clear not-found page', async ({ page }) => {
  for (const [path, title] of [
    [`/applications/${randomUUID()}`, 'Application not found'],
    [`/preparation/questions/${randomUUID()}`, 'Question not found'],
    [`/resume/drafts/${randomUUID()}`, 'Resume draft not found'],
    [`/resume/versions/${randomUUID()}`, 'Resume version not found'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Back to resumes' }).click();
  await expectPage(page, '/resume', 'Resume');
  for (const path of ['/unknown', '/settings/unknown/page', '/applications/not-a-record']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(menu(page)).toBeVisible();
  }
  await page.getByRole('link', { name: 'Go to Today' }).click();
  await expectPage(page, '/today', 'Today');
});
for (const fallback of [false, true]) {
  test(
    'unsaved changes are kept unless the owner agrees to leave ' +
      (fallback ? 'without navigation API' : 'with navigation API'),
    async ({ page }) => {
      if (fallback)
        await page.addInitScript(() => {
          Object.defineProperty(window, 'navigation', { value: undefined, configurable: true });
        });
      let answer = false;
      let answerDelay = 0;
      const questions: string[] = [];
      page.on('dialog', async (dialog) => {
        questions.push(dialog.type());
        if (answerDelay) await delay(answerDelay);
        await (answer ? dialog.accept() : dialog.dismiss());
      });
      const phone = page.getByLabel('Phone');
      const link = (name: string) => menu(page).getByRole('link', { name, exact: true });
      const stays = async (type: string) => {
        await expect.poll(() => questions.splice(0)).toEqual([type]);
        await expect(page).toHaveURL('/resume/profile');
        await expect(phone).toHaveValue('+000 unsaved');
      };
      await page.goto('/today');
      await link('Resume').click();
      await page.getByRole('link', { name: 'Profile', exact: true }).click();
      await link('Settings').click();
      await expectPage(page, '/settings', 'Settings');
      await page.goBack();
      await phone.fill('+000 unsaved');

      await link('Today').click();
      await stays('confirm');
      await page.getByRole('link', { name: 'All resumes', exact: true }).click();
      await stays('confirm');
      await page.evaluate(() => history.back());
      await stays('confirm');
      await page.evaluate(() => history.forward());
      await stays('confirm');
      await page.evaluate(() => history.go(-2));
      await stays('confirm');
      if (!fallback) {
        // The second press arrives while the question about the first one is still open.
        const browser = await page.context().newCDPSession(page);
        answerDelay = 300;
        for (const step of [-1, 1]) {
          const { currentIndex, entries } = await browser.send('Page.getNavigationHistory');
          for (const steps of [step, 2 * step]) {
            const entry = entries[currentIndex + steps];
            if (entry)
              void browser
                .send('Page.navigateToHistoryEntry', { entryId: entry.id })
                .catch(() => {});
            await page.waitForTimeout(80);
          }
          await page.waitForTimeout(1000);
          await stays('confirm');
        }
        answerDelay = 0;
      }
      await page.evaluate(() => location.reload());
      await stays('beforeunload');
      await page.close({ runBeforeUnload: true });
      await stays('beforeunload');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await stays('confirm');

      answer = true;
      await page.reload();
      await expect(phone).not.toHaveValue('+000 unsaved');
      expect(questions.splice(0)).toEqual(['beforeunload']);
      await phone.fill('+000 unsaved');
      answer = false;
      await page.evaluate(() => history.back());
      await stays('confirm');
      answer = true;
      await page.evaluate(() => history.back());
      await expectPage(page, '/resume', 'Resume');
      await expect.poll(() => questions.splice(0)).toEqual(['confirm']);
      await page.goForward();
      await expect(phone).not.toHaveValue('+000 unsaved');
      await phone.fill('+000 unsaved');
      await link('Preparation').click();
      await expectPage(page, '/preparation', 'Preparation');
      expect(questions.splice(0)).toEqual(['confirm']);
      await page.goBack();
      await expectPage(page, '/resume/profile', 'Profile', 'Resume');
      expect(questions).toEqual([]);
    },
  );
}
test('creating a resume does not open its window again after Back', async ({ page }) => {
  const id = randomUUID();
  // Only the finished creation matters here, so the draft itself is not stored.
  await page.route('**/api/v1/resume-drafts', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ json: { id } }) : route.continue(),
  );
  const application = await createApplication(page, 'Draft Window Engineer');
  await page.goto(`/applications/${application.id}`);
  await page.getByRole('link', { name: 'Create tailored resume' }).click();
  await page.getByLabel('Resume name').fill('Synthetic resume');
  await page.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page).toHaveURL(`/resume/drafts/${id}?application=${application.id}`);
  await page.goBack();
  await expect(page).toHaveURL(`/resume?application=${application.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Resume', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to application' }).click();
  await expect(page).toHaveURL(`/applications/${application.id}`);
});
test('the menu works from the keyboard', async ({ page }) => {
  await page.goto('/today');
  await expectPage(page, '/today', 'Today');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const settings = menu(page).getByRole('link', { name: 'Settings', exact: true });
  await menu(page).getByRole('link', { name: 'Preparation', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(settings).toBeFocused();
  expect(await settings.evaluate((link) => getComputedStyle(link).outlineStyle)).toBe('solid');
  await page.keyboard.press('Enter');
  await expectPage(page, '/settings', 'Settings');
});
test('all pages fit a phone and the menu stays within reach', async ({ page }) => {
  const { id } = await createApplication(page, 'Phone Layout Engineer');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/today');
  for (const locale of ['en', 'ru', 'uk']) {
    await page.getByTestId('language-switch').selectOption(locale);
    for (const { path } of [...sections, ...pages, { path: `/applications/${id}` }]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: path })
        .toBe(390);
      for (const link of await page.locator('.main-nav a').all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
        expect(await link.evaluate((item) => item.scrollWidth <= item.clientWidth)).toBe(true);
      }
    }
  }
  await page.getByTestId('language-switch').selectOption('en');
  await menu(page).getByRole('link', { name: 'Applications', exact: true }).click();
  await expectPage(page, '/applications', 'Applications');
  await menu(page).getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('main').getByRole('button', { name: 'Sign out' })).toBeVisible();
});

for (const fallback of [false, true]) {
  test(
    'cancelled navigation keeps notes and vacancy edits ' +
      (fallback ? 'without navigation API' : 'with navigation API'),
    async ({ page }) => {
      if (fallback)
        await page.addInitScript(() =>
          Object.defineProperty(window, 'navigation', { value: undefined, configurable: true }),
        );
      const title = 'History ' + randomUUID();
      const { id } = await createApplication(page, title);
      await page.goto('/applications');
      await page.getByRole('link', { name: new RegExp(title) }).click();
      const note = page.locator('textarea[name=content]');
      await note.fill('Synthetic note');
      const cancel = async (action: () => Promise<unknown>) => {
        const question = page.waitForEvent('dialog', { timeout: 5000 });
        const pending = action();
        const dialog = await question;
        expect(dialog.type()).toBe('confirm');
        await dialog.dismiss();
        await pending;
      };
      await cancel(() => page.evaluate(() => history.back()));
      await expect(page).toHaveURL('/applications/' + id);
      await expect(note).toHaveValue('Synthetic note');
      await page.getByRole('button', { name: 'Add note', exact: true }).click();
      await expect(note).toHaveValue('');
      await page.goBack();
      await expect(page).toHaveURL('/applications');
      await page.getByRole('link', { name: 'Vacancies', exact: true }).click();
      await page.getByRole('button', { name: 'Save vacancy', exact: true }).click();
      const role = page.getByLabel('Role title');
      await role.fill('Keep me');
      if (fallback) await page.setViewportSize({ width: 390, height: 844 });
      await expect(role).toBeInViewport();
      await page.screenshot({
        path: test.info().outputPath(fallback ? 'phone.png' : 'desktop.png'),
      });
      await cancel(() => page.keyboard.press('Escape'));
      await expect(role).toHaveValue('Keep me');
      await cancel(() => page.evaluate(() => history.back()));
      await expect(page).toHaveURL('/applications/vacancies');
      await expect(role).toHaveValue('Keep me');
      page.once('dialog', (dialog) => dialog.accept());
      await page.keyboard.press('Escape');
      await expect(role).toBeHidden();
    },
  );
}
