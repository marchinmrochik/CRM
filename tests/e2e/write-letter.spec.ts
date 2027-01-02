import { addVacancy, respond, test, expect } from './fixtures';

test('a letter works without AI and requires review even when suggested', async ({ page }) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const root = '/api/v1/';
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(root + path, { headers, data });
    expect(response.ok(), path).toBeTruthy();
    return response.json();
  };
  const profile = await read('profile');
  test.skip(!!profile && profile.content.name !== 'Alex Morgan', 'Only use synthetic profiles.');
  if (!profile)
    expect(
      (
        await page.request.put(root + 'profile', {
          headers,
          data: {
            revision: 0,
            content: {
              name: 'Alex Morgan',
              headline: '',
              phone: '',
              email: '',
              location: '',
              website: '',
              facts: [
                {
                  id: crypto.randomUUID(),
                  kind: 'skill',
                  title: 'Skills',
                  text: 'React',
                  approved: true,
                },
              ],
            },
          },
        })
      ).ok(),
    ).toBeTruthy();
  const path = 'settings/ai.routing';
  const initial = await read(path);
  const route = async (value: unknown) => {
    const { version } = await read(path);
    expect(
      (await page.request.put(root + path, { headers, data: { version, value } })).ok(),
    ).toBeTruthy();
  };
  const { id } = await addVacancy(page, {
    company: 'Synthetic letter ' + Date.now(),
    title: 'Engineer',
    description: 'React and Kubernetes.',
  });
  // A letter of a sent application has its own window; before that it is a part of the review.
  await post('applications/' + id + '/transition', {
    revision: 0,
    status: 'applied',
    submittedAt: new Date().toISOString(),
    noResume: true,
  });
  const link = `/applications/${id}?tab=documents`;
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value;
        },
      },
    }),
  );
  try {
    await route({ all: { provider: 'none' } });
    await page.goto(link);
    const editor = page.getByRole('dialog');
    const text = editor.getByLabel('Letter text');
    const save = editor.getByRole('button', { name: 'Save letter' });
    await page.getByRole('button', { name: 'Write a letter' }).click();
    await expect(text).toHaveValue('');
    await expect(editor.getByRole('button', { name: 'Suggest a letter' })).toHaveCount(0);
    await text.fill('I use Kubernetes.');
    await save.click();
    await expect(editor.getByRole('alert')).toContainText('Kubernetes');
    await text.fill('I use React.');
    await save.click();
    await expect(editor).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Copy letter' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied', 'I use React.');
    await route({ tasks: { 'letter.draft': { provider: 'fake' } } });
    await page.reload();
    await page.getByRole('button', { name: 'Edit letter' }).click();
    await editor.getByLabel('Letter language').selectOption('ru');
    await editor.getByRole('button', { name: 'Suggest a letter' }).click();
    await respond(page, 'yes');
    await expect(editor.getByText(/Здравствуйте!/)).toBeVisible({ timeout: 20000 });
    await expect(text).toHaveValue('I use React.');
    await page.screenshot({ path: 'test-results/letter-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await editor.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    await page.screenshot({ path: 'test-results/letter-phone.png' });
    await editor.getByRole('button', { name: 'Use this suggestion' }).click();
    await respond(page, 'yes');
    await expect(text).toHaveValue(/Здравствуйте!/);
    await text.fill('Здравствуйте! Работаю с React.');
    await save.click();
    await expect(editor).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.cover-letter')).toContainText('Здравствуйте! Работаю с React.');
    await page.getByRole('button', { name: 'Edit letter' }).click();
    await expect(editor.getByLabel('Letter language')).toHaveValue('ru');
    await editor.getByRole('button', { name: 'Remove letter' }).click();
    await respond(page, 'yes');
    await expect(page.getByRole('button', { name: 'Write a letter' })).toBeVisible();
  } finally {
    await route(initial.value);
  }
});
