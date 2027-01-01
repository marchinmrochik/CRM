import { respond, test, expect } from './fixtures';
test('edits and deletes each record, preserves submitted text and rejects stale updates', async ({
  page,
}) => {
  test.setTimeout(90000);
  const key = String(Date.now());
  const title = 'Synthetic record ' + key;
  const company = 'Synthetic company ' + key;
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post('/api/v1/' + path, { headers, data });
    expect(res.status(), path).toBe(201);
    return res.json();
  };
  const app = await post('applications/quick', {
    company,
    title,
    url: 'https://example.com/records/' + key,
    description: 'Preserved ' + key,
    submission: { submittedAt: new Date().toISOString(), resumeId: null },
  });
  const path = 'applications/' + app.id;
  const entry = async () => (await page.request.get('/api/v1/' + path)).json();
  await post(path + '/notes', { content: 'Original note' });
  await post(path + '/actions', { title: 'Original action', dueAt: new Date().toISOString() });
  await post(path + '/interviews', {
    type: 'technical',
    scheduledAt: new Date().toISOString(),
    timezone: 'UTC',
  });
  const record = await entry();
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  const save = async () => {
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  };
  await page.goto('/applications/companies');
  const card = page.locator('section.panel').filter({ hasText: company });
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Company name').fill(company + ' updated');
  await save();
  await expect(card.getByText(company + ' updated')).toBeVisible();
  await card.getByRole('button', { name: 'Delete company' }).click();
  await respond(page, 'yes');
  await expect(card.getByText(/Move or delete linked vacancies/)).toBeVisible();
  await page.goto('/applications/vacancies');
  const vacancy = page.locator('.vacancy-card').filter({ hasText: title });
  await vacancy.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Full job description').fill('Changed vacancy text');
  await save();
  await expect(vacancy.getByText('Changed vacancy text')).toBeVisible();
  await page.goto('/' + path);
  await expect(page.getByText('Preserved ' + key)).toBeVisible();
  await btn('Edit note').click();
  await dialog.getByLabel('Note', { exact: true }).fill('Stale edit');
  await post(path + '/notes', { content: 'Other tab' });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByText(/Record changed or removed/)).toBeVisible();
  expect(
    (await entry()).notes.find((n: { id: string }) => n.id === record.notes[0].id).content,
  ).toBe('Original note');
  await page.keyboard.press('Escape');
  await respond(page, 'yes');
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await page
    .locator('.note')
    .filter({ hasText: 'Original note' })
    .getByRole('button', { name: 'Edit note' })
    .click();
  await dialog.getByLabel('Note', { exact: true }).fill('Updated note');
  await save();
  await expect(page.getByText('Updated note')).toBeVisible();
  await btn('Edit action').click();
  await dialog.getByLabel('Action', { exact: true }).fill('Updated action');
  await save();
  await expect(page.getByText('Updated action', { exact: true })).toBeVisible();
  await btn('Edit interview').click();
  await dialog.getByLabel('Interview type').selectOption('final');
  await page.screenshot({ path: 'test-results/records-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/records-phone.png' });
  await save();
  await expect(page.getByText('Final interview', { exact: true })).toBeVisible();
  await btn('Edit details').click();
  await dialog.getByLabel('Technology stack').fill('TypeScript');
  await btn('Add contact').click();
  await dialog.getByLabel('Contact name').fill('Synthetic person');
  await dialog.getByLabel('Contact method').fill('Chat');
  await btn('Save details').click();
  await expect(page.getByText('Synthetic person')).toBeVisible();
  await expect(page.getByText('Technology stack: TypeScript')).toBeVisible();
  await btn('Edit details').click();
  await dialog.getByLabel('Contact name').fill('Updated person');
  await btn('Save details').click();
  await expect(page.getByText('Updated person')).toBeVisible();
  await btn('Edit details').click();
  await btn('Remove contact').click();
  await btn('Save details').click();
  await expect(page.getByText('Updated person')).toHaveCount(0);
  for (const kind of ['note', 'action', 'interview']) {
    await btn('Delete ' + kind)
      .last()
      .click();
    await respond(page, 'yes');
    await expect(
      page.getByText(kind[0].toUpperCase() + kind.slice(1) + ' deleted', { exact: true }),
    ).toBeVisible();
  }
  await btn('Delete application').click();
  await respond(page, 'yes');
  await expect(page).toHaveURL(/\/applications$/);
  expect((await page.request.get('/api/v1/' + path)).status()).toBe(404);
  await page.goto('/applications/vacancies');
  await expect(vacancy).toBeVisible();
  await vacancy.getByRole('button', { name: 'Delete vacancy' }).click();
  await respond(page, 'yes');
  await expect(vacancy).toHaveCount(0);
  await page.goto('/applications/companies');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Delete company' }).click();
  await respond(page, 'yes');
  await expect(card).toHaveCount(0);
});
