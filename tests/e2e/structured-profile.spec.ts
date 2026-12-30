import { test, expect } from './fixtures';
test('jobs, bullet order and stable profile evidence survive language changes and reloads', async ({
  page,
}) => {
  const path = '/api/v1/profile';
  const read = async () => (await page.request.get(path)).json();
  const before = await read();
  test.skip(!!before && before.content.name !== 'Alex Morgan', 'Only edit the synthetic profile.');
  try {
    await page.goto('/resume/profile');
    await page.getByLabel('Full name').fill('Alex Morgan');
    const rows = page.locator('.resume-fact');
    for (let n = await rows.count(); n > 0; n--)
      await page.getByRole('button', { name: 'Remove fact ' + n, exact: true }).click();
    const add = (name: string) =>
      page
        .getByRole('group', { name: 'Add fact' })
        .getByRole('button', { name, exact: true })
        .click();
    await add('Languages');
    await page.getByLabel('Language name').fill('Українська');
    await page.getByLabel('Proficiency').fill('C1');
    await add('Experience');
    await page.getByLabel('Role title').fill('Инженер');
    await page.getByLabel('Company name', { exact: true }).fill('Example Studio');
    await page.getByLabel('Started (YYYY or YYYY-MM)').fill('2022-04');
    const end = page.getByLabel('Ended (YYYY or YYYY-MM)');
    await end.fill('2021');
    await expect(page.getByText('End date must not precede start date.')).toBeVisible();
    await page.getByLabel('I currently work here').check();
    await expect(end).toBeDisabled();
    await expect(end).toHaveValue('');
    await expect(end).toHaveAttribute('placeholder', '');
    await page.getByLabel('Bullet 1', { exact: true }).fill('Розробка сервісу');
    await page.getByRole('button', { name: 'Add bullet' }).click();
    await page.getByLabel('Bullet 2', { exact: true }).fill('Improved tests');
    await page.getByRole('button', { name: 'Move bullet up 2' }).click();
    await rows.last().getByLabel('I confirm this fact is accurate').check();
    await page.getByRole('button', { name: 'Move fact up 2' }).click();
    const save = page.getByRole('button', { name: 'Save profile' });
    await save.click();
    await expect(
      page.getByText('Revision ' + ((before?.revision ?? 0) + 1), { exact: true }),
    ).toBeVisible();
    const saved = await read();
    expect(saved.content.facts.map((f: { kind: string }) => f.kind)).toEqual([
      'experience',
      'language',
    ]);
    const [work] = saved.content.facts;
    expect(work).toMatchObject({
      title: 'Инженер',
      approved: true,
      job: {
        current: true,
        start: '2022-04',
        end: '',
        company: 'Example Studio',
        bullets: [{ text: 'Improved tests' }, { text: 'Розробка сервісу' }],
      },
    });
    for (const lang of ['ru', 'uk', 'en']) {
      await page.getByTestId('language-switch').selectOption(lang);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(rows.first().locator('.job-bullet textarea').first()).toHaveValue(
        'Improved tests',
      );
      await expect(rows.first().locator('.job-bullet textarea').last()).toHaveValue(
        'Розробка сервісу',
      );
      await expect(rows.first().locator('input[placeholder="2021"]')).toHaveValue('2022-04');
      await expect(rows.last().locator('textarea')).toHaveValue('C1');
    }
    await rows.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/profile-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await rows.first().evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => window.scrollBy(0, -70));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.screenshot({ path: 'test-results/profile-phone.png' });
    await page.getByLabel('Bullet 1', { exact: true }).fill('Updated tests');
    await expect(rows.first().getByLabel('I confirm this fact is accurate')).not.toBeChecked();
    await save.click();
    await expect(page.getByText('Revision ' + (saved.revision + 1), { exact: true })).toBeVisible();
    const updated = (await read()).content.facts[0];
    expect(updated.id).toBe(work.id);
    expect(updated.job.bullets[0].id).toBe(work.job.bullets[0].id);
    expect(updated.approved).toBe(false);
  } finally {
    if (before) {
      const current = await read();
      if (current.revision !== before.revision) {
        expect(current.content.name).toBe('Alex Morgan');
        const response = await page.request.put(path, {
          headers: {
            Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
            'X-Jobhunt-Client': 'web',
          },
          data: { revision: current.revision, content: before.content },
        });
        expect(response.ok()).toBe(true);
        expect((await read()).content).toEqual(before.content);
      }
    }
  }
});
