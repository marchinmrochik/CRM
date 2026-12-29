// Checks .env with the rules of the app before a script changes the database.
// Usage: node --import tsx scripts/check-settings.mjs. Prints names of settings, never values.
import { runtimeRoleName } from './runtime-role-sql.mjs';

const wrong = new Set();
try {
  const { settings } = await import('../apps/api/src/config.ts');
  if (settings.RUNTIME_DATABASE_USER && !runtimeRoleName.test(settings.RUNTIME_DATABASE_USER))
    wrong.add('RUNTIME_DATABASE_USER');
  for (const [name, value] of Object.entries(settings))
    if (String(value).startsWith('replace_with_')) wrong.add(name);
} catch (error) {
  // The app reports "Invalid configuration: NAME, NAME" or a reserved port, without values.
  wrong.add(error.message.replace('Invalid configuration: ', ''));
}
if (wrong.size) {
  console.error(`Missing or wrong settings in .env: ${[...wrong].join(', ')}`);
  process.exitCode = 1;
}
