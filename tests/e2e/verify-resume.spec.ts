import { test, expect } from './fixtures';

test('unsupported manual edits are recoverable but cannot be published', async ({ page }) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const root = '/api/v1/';
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(root + path, { headers, data });
    expect(response.ok(), path).toBeTruthy();
    return response.json();
  };
  const profile = await (await page.request.get(root + 'profile')).json();
  test.skip(!!profile && profile.content.name !== 'Alex Morgan', 'Only use a synthetic candidate.');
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
              email: '',
              phone: '',
              website: '',
              location: '',
              facts: [
                {
                  id: crypto.randomUUID(),
                  kind: 'skill',
                  title: 'Frontend',
                  text: 'React',
                  approved: true,
                },
              ],
            },
          },
        })
      ).ok(),
    ).toBeTruthy();
  const { id: companyId } = await post('companies', { name: 'Synthetic check ' + Date.now() });
  const { id: vacancyId } = await post('vacancies', {
    companyId,
    title: 'Developer',
    description: 'Kubernetes preferred.',
  });
  const draft = await post('resume-drafts', { vacancyId, name: 'Frontend Developer' });
  await page.goto('/resume/drafts/' + draft.id);
  const wording = page.getByLabel('Resume wording').first();
  const original = await wording.inputValue();
  await wording.fill('Kubernetes. Reduced latency by 92%.');
  const save = page.getByRole('button', { name: 'Save draft', exact: true });
  await save.click();
  const warning = page.locator('.fact-issues');
  await expect(warning).toContainText('Kubernetes');
  await page.reload();
  await expect(warning).toContainText('92%');
  const review = page.getByRole('button', { name: 'Review and publish' });
  await expect(review).toBeDisabled();
  const blocked = await page.request.post(root + 'resume-drafts/' + draft.id + '/publish', {
    headers,
    data: { revision: draft.revision + 1, approved: true },
  });
  expect(blocked.status()).toBe(400);
  expect(await blocked.text()).toContain('Resolve unverified facts');
  await page.screenshot({ path: 'test-results/fact-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await warning.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/fact-phone.png' });
  await warning.getByRole('button').first().click();
  await expect(wording).toBeFocused();
  await wording.fill(original);
  await save.click();
  await expect(review).toBeEnabled();
  await expect(warning).toHaveCount(0);
});
