// Checks .env with the rules of the app before a script changes the database.
// Usage: node --import tsx scripts/check-settings.mjs [--reset port database]. Prints names, never values.
import { runtimeRoleName } from './runtime-role-sql.mjs';

const wrong = new Set();
try {
  const { settings } = await import('../apps/api/src/config.ts');
  // Reset runs migrations on the host, where Compose publishes PostgreSQL only on IPv4 loopback.
  if (process.argv[2] === '--reset') {
    if (settings.DATABASE_HOST !== '127.0.0.1') wrong.add('DATABASE_HOST');
    if (settings.POSTGRES_DB !== process.argv[4]) wrong.add('POSTGRES_DB');
    if (String(settings.POSTGRES_PORT) !== process.argv[3]) wrong.add('POSTGRES_PORT');
  }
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
