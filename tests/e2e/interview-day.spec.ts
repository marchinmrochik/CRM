import { addVacancy, openTab, test, expect } from './fixtures';

const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };
const day = (shift: number) => {
  const date = new Date(Date.now() + shift * 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

test('a letter sets the interview, and the interview sets the topics and the plan', async ({
  page,
}) => {
  const read = async (path: string) => (await page.request.get(root + path)).json();
  const send = async (path: string, data: object, method: 'post' | 'put' = 'post') => {
    const response = await page.request[method](root + path, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const route = async (value: object) => {
    const { version } = await read('settings/ai.routing');
    await send('settings/ai.routing', { version, value }, 'put');
  };
  const initial = await read('settings/ai.routing');
  const study = await read('preparation/study');
  for (const number of [1, 2])
    await addVacancy(page, {
      company: `Demand Company ${number}`,
      title: 'Senior Engineer',
      description: 'Terraform and Git',
    });
  const { id } = await addVacancy(page, {
    company: 'Letter Company',
    title: 'Senior Platform Engineer',
    description: 'Requirements:\n- Terraform\n- Linux',
  });
  await send(`applications/${id}/transition`, {
    revision: 0,
    status: 'applied',
    submittedAt: new Date(Date.now() - 86400000).toISOString(),
    noResume: true,
  });
  await route({ all: { provider: 'fake' } });
  try {
    await page.goto(`/applications/${id}`);
    const letter = page.getByLabel('Text of the letter');
    await letter.fill(
      `We liked your resume.\nStatus: interview\nInterview: ${day(9)} 15:30\nAction: Send a portfolio`,
    );
    await page.getByRole('button', { name: 'Read with AI' }).click();
    const changes = page.getByRole('group', { name: 'Suggested by the letter' });
    await expect(changes.getByRole('heading', { name: 'New status: Interview' })).toBeVisible({
      timeout: 20000,
    });
    await expect(changes.getByText(`Interview: ${day(9)} 15:30`)).toBeVisible();
    await expect(changes.getByLabel('Scheduled date')).toHaveValue(`${day(9)}T15:30`);
    await page.screenshot({ path: 'test-results/screens/letter.png', fullPage: true });
    // Nothing has changed yet.
    expect(await read(`applications/${id}`)).toMatchObject({ status: 'applied', interviews: [] });
    await changes.getByRole('button', { name: 'Change the status' }).click();
    await expect(changes.getByRole('heading', { name: /New status/ })).toHaveCount(0);
    await changes.getByRole('button', { name: 'Add next action' }).click();
    await expect(changes.getByText('Saved.')).toBeVisible();
    await expect(page.getByText('Send a portfolio', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Keep as a note' }).click();
    await expect(page.getByText('The letter is saved in the notes.')).toBeVisible();
    const saved = await read(`applications/${id}`);
    expect(saved).toMatchObject({ status: 'interview' });
    expect(saved.interviews).toHaveLength(1);
    expect(saved.actions).toHaveLength(1);
    expect(saved.notes[0].content).toContain('We liked your resume.');

    await openTab(page, 'Interviews');
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Add to a calendar (.ics)' }).click();
    expect((await download).suggestedFilename()).toBe('interview.ics');
    await page.getByRole('link', { name: 'Study its topics until this day' }).click();
    await expect(page.getByText(/Found and selected: .*Terraform/)).toBeVisible();
    const demand = page.locator('section', {
      has: page.getByRole('heading', { name: 'What your vacancies ask for' }),
    });
    const terraform = demand.getByRole('listitem').filter({ hasText: 'Terraform' });
    await expect(terraform).toContainText('not in the profile');
    await expect(terraform).toContainText('Chosen');
    await demand.getByRole('button', { name: 'Add the topic Git', exact: true }).click();
    await expect(demand.getByRole('listitem').filter({ hasText: 'Git' })).toContainText('Chosen');
    await page.screenshot({ path: 'test-results/screens/demand.png', fullPage: true });
    await page.getByRole('button', { name: 'Save choice' }).click();
    await expect(page.getByLabel('Be ready by')).toHaveValue(day(9));
    await expect(page.getByText('This is the day of the interview.')).toBeVisible();
  } finally {
    await route(initial.value);
    const { version } = await read('preparation/study');
    await send(
      'preparation/study',
      { version, language: study.language ?? 'en', topics: study.topics },
      'put',
    );
  }
});
