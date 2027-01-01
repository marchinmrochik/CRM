import { respond, test, expect } from './fixtures';

test('a saved vacancy opens a grounded proposal and keeps missing skills out of the draft', async ({
  page,
}) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const root = '/api/v1/';
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(root + path, { headers, data });
    expect(res.ok(), path).toBeTruthy();
    return res.json();
  };
  const profile = await read('profile');
  test.skip(!!profile && profile.content.name !== 'Alex Morgan', 'Only use a synthetic candidate.');
  if (!profile) {
    const content = {
      name: 'Alex Morgan',
      headline: '',
      email: '',
      phone: '',
      location: '',
      website: '',
      facts: [
        {
          id: crypto.randomUUID(),
          kind: 'skill',
          title: 'Front end',
          text: 'React',
          approved: true,
        },
      ],
    };
    expect(
      (await page.request.put(root + 'profile', { headers, data: { revision: 0, content } })).ok(),
    ).toBeTruthy();
  }
  const routePath = 'settings/ai.routing';
  const initial = await read(routePath);
  const route = async (value: unknown) => {
    const { version } = await read(routePath);
    expect(
      (await page.request.put(root + routePath, { headers, data: { version, value } })).ok(),
    ).toBeTruthy();
  };
  const title = 'Proposal engineer ' + Date.now();
  const { id: companyId } = await post('companies', { name: 'Synthetic proposal ' + Date.now() });
  const vacancy = await post('vacancies', {
    companyId,
    title,
    description: 'React required. Kubernetes preferred.',
  });
  const card = page.locator('.vacancy-card').filter({ hasText: title });
  try {
    await route({ tasks: { 'resume.tailor': { provider: 'fake' } } });
    await page.goto('/applications/vacancies');
    const start = card.getByRole('button', { name: 'Tailor with AI' });
    const previous = (await read('resume-drafts')).length;
    await start.click();
    await respond(page, 'no');
    expect((await read('resume-drafts')).length).toBe(previous);
    await start.click();
    await respond(page, 'yes');
    await expect(page).toHaveURL(/\/resume\/drafts\//);
    const path = 'resume-drafts/' + new URL(page.url()).pathname.split('/').at(-1);
    const panel = page.locator('.proposal');
    await expect(panel.getByText('Missing evidence', { exact: true })).toBeVisible({
      timeout: 20000,
    });
    await expect(panel.getByText('Kubernetes preferred.', { exact: true })).toBeVisible();
    await expect(panel.getByText('Supported', { exact: true })).toBeVisible();
    const before = await read(path);
    expect(before.vacancySnapshot.id).toBe(vacancy.id);
    expect(before.requirements).toEqual([]);
    await page.reload();
    const apply = panel.getByRole('button', { name: 'Replace draft with proposal' });
    await expect(apply).toBeVisible();
    await page.screenshot({ path: 'test-results/tailor-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.getByText('Missing evidence', { exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.screenshot({ path: 'test-results/tailor-phone.png' });
    const accept = panel.getByRole('button', { name: 'Accept suggestion', exact: true }).first();
    const reject = panel.getByRole('button', { name: 'Reject suggestion', exact: true }).last();
    await accept.focus();
    await accept.press('Enter');
    await expect(accept).toHaveAttribute('aria-pressed', 'true');
    await expect(accept).toBeFocused();
    await reject.press('Space');
    await expect(reject).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(accept).toHaveAttribute('aria-pressed', 'true');
    await expect(reject).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByRole('button', { name: 'Save accepted changes' })).toBeEnabled();
    expect((await read(path)).content).toEqual(before.content);
    await accept.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: 'test-results/review-phone.png' });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => window.scrollBy(0, -68));
    await page.screenshot({ path: 'test-results/review-desktop.png' });
    await panel.getByRole('button', { name: 'Reject all changes' }).click();
    await expect(panel.getByRole('button', { name: 'Save accepted changes' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Accept all changes' }).click();
    await expect(accept).toHaveAttribute('aria-pressed', 'true');
    const suggested = panel.getByLabel(/^Suggested text, can be changed/).last();
    const own = (await suggested.inputValue()) + ' In my own words.';
    await suggested.fill(own);
    await apply.click();
    await expect(
      page.getByText('Revision ' + (before.revision + 1), { exact: true }),
    ).toBeVisible();
    const saved = await read(path);
    expect(saved.requirements[1]).toMatchObject({ state: 'unsupported', factIds: [] });
    expect(JSON.stringify(saved.content)).not.toContain('Kubernetes');
    const { headline, blocks } = saved.content;
    expect([headline, ...blocks.map(({ text }: { text: string }) => text)]).toContain(own);
    expect(saved.versions).toHaveLength(0);
    await route({ all: { provider: 'none' } });
    await page.goto('/applications/vacancies');
    await card.getByRole('button', { name: 'Create resume draft' }).click();
    await expect(page.getByRole('button', { name: 'Save draft' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Suggest a tailored resume' })).toHaveCount(0);
  } finally {
    await route(initial.value);
  }
});
