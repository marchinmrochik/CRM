import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };
const pages = [
  '/today',
  '/demo',
  '/applications',
  '/applications/vacancies',
  '/applications/companies',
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
  '/settings/topics',
  '/settings/voice',
  '/settings/data',
  '/settings/system',
];
for (const width of [1440, 390])
  test(`every section can be used with assistive tools at ${width} px`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width, height: 900 });
    const applications = await (await page.request.get(root + 'applications')).json();
    const vacancies = await (await page.request.get(root + 'vacancies')).json();
    let id = applications[0]?.id as string | undefined;
    if (!id && vacancies[0])
      id = (
        await (
          await page.request.post(root + 'applications', {
            headers,
            data: { vacancyId: vacancies[0].id },
          })
        ).json()
      ).id;
    const details = id
      ? ['', '/prepare', '/debrief'].map((part) => `/applications/${id}${part}`)
      : [];
    const problems: string[] = [];
    for (const path of [...pages, ...details]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      for (const { id: rule, nodes } of violations)
        problems.push(...nodes.map((node) => `${path} ${rule}: ${node.target.join(' ')}`));
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      if (wide > width) problems.push(`${path} is ${wide} px wide`);
    }
    expect(problems).toEqual([]);
  });
