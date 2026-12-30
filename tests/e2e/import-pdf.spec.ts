import { PDFDocument } from 'pdf-lib';
import { test, expect } from './fixtures';

test('PDF preview works offline and optional AI adds only chosen unapproved facts to the editor', async ({
  page,
}) => {
  const headers = {
    Origin: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:43170',
    'X-Jobhunt-Client': 'web',
  };
  const routePath = '/api/v1/settings/ai.routing';
  const read = async (path: string) => (await page.request.get('/api/v1/' + path)).json();
  const before = await read('profile');
  const initial = await read('settings/ai.routing');
  const route = async (value: unknown) => {
    const { version } = await read('settings/ai.routing');
    expect(
      (await page.request.put(routePath, { headers, data: { version, value } })).ok(),
    ).toBeTruthy();
  };
  const doc = await PDFDocument.create();
  const sheet = doc.addPage();
  [
    'Alex Morgan',
    'alex@example.com',
    'Address: 123 Example Street',
    'Skills: TypeScript',
    'React',
  ].forEach((line, i) => sheet.drawText(line, { x: 32, y: 760 - i * 28 }));
  const pdf = {
    name: 'sample.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  };
  try {
    await route({ all: { provider: 'none' } });
    await page.goto('/resume/profile');
    const file = page.getByLabel('Choose a PDF resume.');
    await file.setInputFiles({ ...pdf, buffer: Buffer.from('not a pdf') });
    await expect(page.getByText('Damaged or incomplete PDF.')).toBeVisible();
    await file.setInputFiles(pdf);
    await expect(page.getByLabel('Extracted text')).toHaveValue(/alex@example\.com/);
    await expect(page.getByText('AI is off.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Suggest profile facts' })).toHaveCount(0);
    expect(await read('profile')).toEqual(before);
    await route({ tasks: { 'resume.import': { provider: 'fake' } } });
    await page.reload();
    await file.setInputFiles(pdf);
    const source = page.getByLabel('Text for AI', { exact: true });
    await expect(source).toHaveValue(/Skills: TypeScript/);
    expect(await source.inputValue()).not.toMatch(/Alex|Morgan|example|Street/i);
    const submit = page.getByRole('button', { name: 'Suggest profile facts' });
    await expect(submit).toBeDisabled();
    const consent = page.getByRole('checkbox', { name: /I checked this text/ });
    await consent.check();
    await source.fill('Skills: TypeScript');
    await expect(consent).not.toBeChecked();
    await consent.check();
    await submit.click();
    await expect(page.getByRole('heading', { name: 'Proposed facts' })).toBeVisible({
      timeout: 25000,
    });
    expect(await read('profile')).toEqual(before);
    const option = page.locator('.import-choices label').filter({ hasText: 'TypeScript' });
    await option.getByRole('checkbox').check();
    await page.screenshot({ path: 'test-results/import-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await option.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.screenshot({ path: 'test-results/import-phone.png' });
    await page.getByRole('button', { name: 'Add selection to editor' }).click();
    await expect(page.locator('.resume-fact').last().getByLabel('Skills and tools')).toHaveValue(
      'TypeScript',
    );
    await expect(
      page.locator('.resume-fact').last().getByLabel('I confirm this fact is accurate'),
    ).not.toBeChecked();
    expect(await read('profile')).toEqual(before);
  } finally {
    await route(initial.value);
  }
});
