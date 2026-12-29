import { test, expect } from './fixtures';
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { sessionFile } from './session';
const settings = parse(readFileSync('.env'));
test('sign-in refuses a wrong password and opens the workspace in the chosen language', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('language-switch').selectOption('ru');
  await page.getByLabel('Пароль владельца').fill('incorrect-password');
  const refused = page.waitForResponse('**/api/v1/auth/login');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  expect((await refused).status()).toBe(401);
  await expect(page.locator('.error[role=alert]')).toContainText('Неверный пароль.');
  await page
    .getByLabel('Пароль владельца')
    .fill(process.env.OWNER_PASSWORD ?? settings.OWNER_PASSWORD);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Обзор', exact: true })).toBeVisible();
  await page.getByTestId('language-switch').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await page.context().storageState({ path: sessionFile });
});
