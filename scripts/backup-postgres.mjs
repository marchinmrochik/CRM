import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { relative } from 'node:path';
import { once } from 'node:events';

async function docker(args, input, output) {
  const child = spawn('docker', args, {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 480000,
  });
  let text = '';
  if (!input) child.stdin.end();
  if (!output)
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      text += chunk;
    });
  try {
    const [[code]] = await Promise.all([
      once(child, 'close'),
      input ? pipeline(createReadStream(input), child.stdin) : undefined,
      output
        ? pipeline(child.stdout, createWriteStream(output, { flags: 'wx', mode: 0o600 }))
        : undefined,
    ]);
    if (code !== 0) throw new Error('Database command failed');
    return text.trim();
  } catch (e) {
    child.kill();
    throw e;
  }
}
export async function localEngine() {
  if (process.env.DOCKER_HOST) throw new Error('Unexpected engine override');
  const host = await docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
  if (!/^(npipe:\/\/\/+\.\/pipe\/[\w-]+|unix:\/\/\/[^:]+)$/.test(host))
    throw new Error('Expected local engine');
  return ['--host', host];
}
export async function projectDatabase(root, user, database) {
  const engine = await localEngine();
  const container = await docker([
    ...engine,
    'ps',
    '--quiet',
    '--no-trunc',
    '--filter',
    'label=com.docker.compose.project=jobhunt-crm',
    '--filter',
    'label=com.docker.compose.service=postgres',
  ]);
  if (!/^[a-f0-9]{64}$/.test(container)) throw new Error('Expected one local database');
  const labels = JSON.parse(
    await docker([...engine, 'inspect', '--format', '{{json .Config.Labels}}', container]),
  );
  const path = labels['com.docker.compose.project.working_dir'];
  if (!path || relative(root, path) !== '') throw new Error('Wrong working copy');
  const db = postgres(engine, container, user, database);
  if ((await db.sql(database, 'SELECT current_database()')) !== database)
    throw new Error('Wrong database');
  return db;
}
export function postgres(engine, container, user, database) {
  if (![user, database].every((v) => typeof v === 'string' && /^[a-zA-Z0-9_-]+$/.test(v)))
    throw new Error('Invalid configuration');
  const run = (args, input, output) =>
    docker([...engine, 'exec', '-i', container, ...args], input, output);
  const sql = (db, statement) =>
    run(['psql', '-X', '-U', user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-At', '-c', statement]);
  const hasArtifacts = async (db) =>
    (await sql(db, `SELECT to_regclass('public."ResumeArtifact"') IS NOT NULL`)) === 't';
  return {
    database,
    sql,
    hasArtifacts,
    dump: (file) =>
      run(['pg_dump', '-U', user, '-d', database, '--format=custom'], undefined, file),
    restore: (db, file) =>
      run(['pg_restore', '-U', user, '-d', db, '--exit-on-error', '--no-owner', '--no-acl'], file),
    references: async (db) =>
      (await hasArtifacts(db))
        ? JSON.parse(
            await sql(
              db,
              `SELECT coalesce(json_agg(json_build_object('file',"storageKey",'checksum',checksum)),'[]'::json) FROM "ResumeArtifact"`,
            ),
          )
        : null,
  };
}
