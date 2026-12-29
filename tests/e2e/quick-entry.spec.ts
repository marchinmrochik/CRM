import { test, expect } from './fixtures';
test('quick entry survives closing, warns on tracked duplicates and opens the submitted record', async ({
  page,
}) => {
  const company = 'Example Quick ' + Date.now();
  const title = 'Quick role';
  const url = 'https://example.com/jobs/' + Date.now();
  const add = page.getByRole('button', { name: 'Quick add', exact: true });
  for (const path of ['/today', '/resume', '/preparation', '/applications', '/settings']) {
    await page.goto(path);
    await expect(add).toBeVisible();
  }
  await add.click();
  const dialog = page.getByRole('dialog');
  const fill = async (link: string) => {
    await dialog.getByLabel('Vacancy link').fill(link);
    await dialog.getByLabel('Full job description').fill('Synthetic role details');
    await dialog.getByLabel('Company name').fill(company);
    await dialog.getByLabel('Role title').fill(title);
  };
  await fill(url + '?utm_source=example');
  await page.keyboard.press('Escape');
  await add.click();
  await expect(dialog.getByLabel('Role title')).toHaveValue(title);
  await dialog.getByLabel('Already applied').check();
  await dialog.getByLabel('Resume actually sent').selectOption('none');
  await page.screenshot({ path: 'test-results/quick-desktop.png' });
  await dialog.getByRole('button', { name: 'Save application' }).click();
  await dialog.getByRole('link', { name: 'Open application' }).click();
  await expect(page.getByText('Draft → Applied')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await add.click();
  await fill(url);
  await dialog.getByRole('button', { name: 'Save application' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await page.screenshot({ path: 'test-results/quick-phone.png' });
  await dialog.getByRole('button', { name: 'Save anyway' }).click();
  await dialog.getByRole('link', { name: 'Open application' }).click();
  await expect(page.getByLabel('New status')).toHaveValue('draft');
});
