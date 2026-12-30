import { test, expect } from './fixtures';
test('an older draft can adopt profile changes in stages and recheck retained wording', async ({
  page,
}) => {
  const root = '/api/v1/';
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const read = async () => (await page.request.get(root + 'profile')).json();
  const save = async (content: unknown) => {
    const prev = await read();
    const response = await page.request.put(root + 'profile', {
      headers,
      data: { revision: prev?.revision ?? 0, content },
    });
    expect(response.ok()).toBeTruthy();
  };
  const create = async (path: string, data: unknown) => {
    const response = await page.request.post(root + path, { headers, data });
    expect(response.ok(), path).toBeTruthy();
    return response.json();
  };
  const initial = await read();
  test.skip(!!initial && initial.content.name !== 'Alex Morgan', 'Synthetic profile only.');
  const fact = {
    id: crypto.randomUUID(),
    kind: 'skill',
    title: 'Skills',
    text: 'React',
    approved: true,
  };
  const content = {
    name: 'Alex Morgan',
    email: '',
    phone: '',
    location: '',
    website: '',
    headline: 'Developer',
    facts: [fact],
  };
  try {
    await save(content);
    const { id: companyId } = await create('companies', { name: 'Synthetic update ' + Date.now() });
    const { id: vacancyId } = await create('vacancies', {
      companyId,
      title: 'Engineer',
      description: 'React required.',
    });
    const { id } = await create('resume-drafts', { name: 'Engineer', vacancyId });
    await save({ ...content, headline: 'Updated role', facts: [{ ...fact, text: 'Docker' }] });
    await page.goto('/resume/drafts/' + id);
    const changes = page.locator('.profile-updates');
    const publish = page.getByRole('button', { name: 'Review and publish' });
    await expect(publish).toBeDisabled();
    await expect(changes).toContainText('Docker');
    await changes.getByRole('button', { name: 'Apply this update' }).first().press('Enter');
    await expect(page.getByLabel('Professional headline')).toHaveValue('Updated role');
    await page.reload();
    await expect(changes.locator('article')).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await changes.getByRole('button', { name: 'Keep wording and recheck' }).press('Space');
    await expect(changes).toHaveCount(0);
    await expect(page.locator('.fact-issues')).toContainText('React');
    await expect(publish).toBeDisabled();
    const wording = page.getByLabel('Resume wording');
    await wording.fill('Used Docker for local testing.');
    await page.getByRole('button', { name: 'Save draft' }).press('Enter');
    await expect(publish).toBeEnabled();
    await page.reload();
    await expect(wording).toHaveValue('Used Docker for local testing.');
    await expect(publish).toBeEnabled();
  } finally {
    if (initial) await save(initial.content);
  }
});
