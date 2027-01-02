import { addVacancy, openTab, respond, withProfile, test, expect } from './fixtures';
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
const sections = [
  { path: '/today', name: 'Today' },
  { path: '/applications', name: 'Applications' },
  { path: '/resume', name: 'Resume' },
  { path: '/preparation', name: 'Preparation' },
  { path: '/settings', name: 'Settings' },
];
const pages = [
  { path: '/applications/feed', section: 'Applications', name: 'New vacancies' },
  { path: '/applications/statistics', section: 'Applications', name: 'Statistics' },
  { path: '/resume/profile', section: 'Resume', name: 'Profile' },
  { path: '/preparation/topics', section: 'Preparation', name: 'What to study', tab: 'Overview' },
  { path: '/preparation/plan', section: 'Preparation', name: 'Study plan', tab: 'Overview' },
  { path: '/preparation/questions', section: 'Preparation', name: 'Questions' },
  { path: '/settings/browser', section: 'Settings', name: 'Browser button' },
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
const createApplication = (page: Page, title: string) =>
  addVacancy(page, { title, company: `Navigation Company ${Date.now()}` });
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
  for (const { path, name, section, tab = name } of pages) {
    await page.goto(path);
    await expectPage(page, path, name, section);
    await expect(page.locator('.section-nav [aria-current]')).toHaveText(tab);
  }
  await page.getByTestId('language-switch').selectOption('ru');
  await expect(page).toHaveTitle('Состояние системы · Job Search OS');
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
test('unsaved changes are kept unless the owner agrees to leave', async ({ page }) => {
  let agree = false;
  page.on('dialog', async (dialog) => {
    // The browser asks by itself only when the page closes.
    expect(dialog.type()).toBe('beforeunload');
    await (agree ? dialog.accept() : dialog.dismiss());
  });
  const question = page.getByRole('alertdialog');
  const phone = page.getByLabel('Phone');
  const link = (name: string) => menu(page).getByRole('link', { name, exact: true });
  const unchanged = async () => {
    await expect(question).toHaveCount(0);
    await expect(page).toHaveURL('/resume/profile');
    await expect(phone).toHaveValue('+000 unsaved');
  };
  const stays = async () => {
    await expect(question).toContainText('You have unsaved changes.');
    await respond(page, 'no');
    await unchanged();
  };
  const go = (steps: number) => page.evaluate((by) => history.go(by), steps);
  await page.goto('/today');
  await link('Resume').click();
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await link('Settings').click();
  await expectPage(page, '/settings', 'Settings');
  await page.goBack();
  await phone.fill('+000 unsaved');

  await link('Today').click();
  await stays();
  await page.getByRole('link', { name: 'All resumes', exact: true }).click();
  await stays();
  for (const steps of [-1, 1, -2]) {
    await go(steps);
    await stays();
  }
  // The second press arrives while the question about the first one is still open.
  const browser = await page.context().newCDPSession(page);
  for (const step of [-1, 1]) {
    const { currentIndex, entries } = await browser.send('Page.getNavigationHistory');
    for (const steps of [step, 2 * step]) {
      const entry = entries[currentIndex + steps];
      if (entry)
        void browser.send('Page.navigateToHistoryEntry', { entryId: entry.id }).catch(() => {});
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(1000);
    await stays();
  }
  await page.evaluate(() => location.reload());
  await unchanged();
  await page.close({ runBeforeUnload: true });
  await unchanged();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await stays();

  agree = true;
  await page.reload();
  await expect(phone).not.toHaveValue('+000 unsaved');
  await phone.fill('+000 unsaved');
  await go(-1);
  await stays();
  await go(-1);
  await respond(page, 'yes');
  await expectPage(page, '/resume', 'Resume');
  await expect(question).toHaveCount(0);
  await page.goForward();
  await expect(phone).not.toHaveValue('+000 unsaved');
  await phone.fill('+000 unsaved');
  await link('Preparation').click();
  await respond(page, 'yes');
  await expectPage(page, '/preparation', 'Preparation');
  await page.goBack();
  await expectPage(page, '/resume/profile', 'Profile', 'Resume');
  await expect(question).toHaveCount(0);
});
test('a resume without a profile leads to the profile', async ({ page }) => {
  await page.route('**/api/v1/profile', (route) => route.fulfill({ json: null }));
  await page.goto('/resume');
  await page.getByRole('button', { name: 'Create tailored resume' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('A resume is made from your profile');
  await expect(dialog.getByRole('button', { name: 'Create draft' })).toHaveCount(0);
  await dialog.getByRole('link', { name: 'Fill in the profile' }).click();
  await expect(page).toHaveURL('/resume/profile');
});
test('creating a resume does not open its window again after Back', async ({ page }) => {
  const id = randomUUID();
  // Only the finished creation matters here, so the draft itself is not stored.
  await page.route('**/api/v1/resume-drafts', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ json: { id } }) : route.continue(),
  );
  await withProfile(page);
  const application = await createApplication(page, 'Draft Window Engineer');
  const { id: source, vacancyId } = application;
  await page.goto(`/resume?create=true&vacancy=${vacancyId}&application=${source}`);
  await page.getByLabel('Resume name').fill('Synthetic resume');
  await page.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page).toHaveURL(`/resume/drafts/${id}?application=${application.id}`);
  await page.goBack();
  await expect(page).toHaveURL(`/resume?application=${application.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Resume', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to application' }).click();
  await expect(page).toHaveURL(`/applications/${application.id}?tab=documents`);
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
  for (const locale of ['en', 'ru']) {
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

test('every part of an application has its own address', async ({ page }) => {
  const title = 'Tabs ' + randomUUID();
  const { id } = await createApplication(page, title);
  await page.goto(`/applications/${id}?tab=vacancy`);
  await expect(page.getByText('Synthetic vacancy.')).toBeVisible();
  for (const [name, tab, heading] of [
    ['Interviews', 'interviews', 'Interviews'],
    ['Notes and history', 'history', 'Activity timeline'],
    ['Resume and letter', 'documents', 'Prepare the application'],
  ]) {
    await openTab(page, name);
    await expect(page).toHaveURL(`/applications/${id}?tab=${tab}`);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Activity timeline' })).toBeVisible();
  await page.goto(`/applications/${id}?tab=unknown`);
  await expect(page.getByRole('heading', { name: 'Application details' })).toBeVisible();
});
test('cancelled navigation keeps notes and vacancy edits', async ({ page }) => {
  const title = 'History ' + randomUUID();
  const { id } = await createApplication(page, title);
  await page.goto('/applications');
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await openTab(page, 'Notes and history');
  const note = page.locator('textarea[name=content]');
  await note.fill('Synthetic note');
  const cancel = async (action: () => Promise<unknown>) => {
    await action();
    await respond(page, 'no');
  };
  await cancel(() => page.evaluate(() => history.back()));
  await expect(page).toHaveURL(`/applications/${id}?tab=history`);
  await expect(note).toHaveValue('Synthetic note');
  await page.getByRole('button', { name: 'Add note', exact: true }).click();
  await expect(note).toHaveValue('');
  await page.goBack();
  await expect(page).toHaveURL(`/applications/${id}`);
  await page.getByRole('button', { name: 'Edit details' }).click();
  const role = page.getByLabel('Role title');
  await role.fill('Keep me');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(role).toBeInViewport();
    await page.screenshot({ path: test.info().outputPath(`${width}.png`) });
  }
  await cancel(() => page.keyboard.press('Escape'));
  await expect(role).toHaveValue('Keep me');
  await cancel(() => page.evaluate(() => history.back()));
  await expect(page).toHaveURL(`/applications/${id}`);
  await expect(role).toHaveValue('Keep me');
  await page.keyboard.press('Escape');
  await respond(page, 'yes');
  await expect(role).toBeHidden();
});
