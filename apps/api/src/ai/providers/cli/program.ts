import { spawn, type ChildProcess } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { InvalidAnswer } from '../../errors';

/** What is started: always a real executable and never a command line for a shell. */
export interface Program {
  file: string;
  args: string[];
}
export interface Surroundings {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
}
const variable = (env: NodeJS.ProcessEnv, name: string) =>
  Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1] ?? '';

/** Looks where installers put the program: the folders of PATH, then the usual ones. */
export async function findProgram(
  name: string,
  { env, platform }: Surroundings,
): Promise<Program | null> {
  const windows = platform === 'win32';
  const home = variable(env, windows ? 'USERPROFILE' : 'HOME');
  const npm = variable(env, 'APPDATA');
  const folders = [
    ...variable(env, 'PATH').split(delimiter),
    ...(home ? [join(home, '.local', 'bin')] : []),
    ...(windows && npm ? [join(npm, 'npm')] : []),
  ].filter(Boolean);
  for (const folder of new Set(folders)) {
    if (!windows) {
      const file = join(folder, name);
      if ((await isFile(file)) && (await runnable(file))) return { file, args: [] };
      continue;
    }
    if (await isFile(join(folder, `${name}.exe`)))
      return { file: join(folder, `${name}.exe`), args: [] };
    const target = await shimTarget(join(folder, `${name}.cmd`));
    if (target) return target;
  }
  return null;
}
const isFile = async (path: string) => !!(await stat(path).catch(() => null))?.isFile();
const runnable = (path: string) =>
  access(path, constants.X_OK).then(
    () => true,
    () => false,
  );
/**
 * npm and pnpm install a program on Windows as a batch file. Running it would need cmd.exe, which
 * reads special characters of the arguments, so the file it names is started instead.
 */
async function shimTarget(shim: string): Promise<Program | null> {
  const text = await readFile(shim, 'utf8').catch(() => '');
  if (!text || text.length > 10000) return null;
  const named = [...text.matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+\.(?:exe|cjs|mjs|js))"/gi)]
    .map((match) => match[1])
    .filter((path) => !/(^|\\)node\.exe$/i.test(path));
  for (const path of named.reverse()) {
    const file = join(dirname(shim), ...path.split('\\').filter(Boolean)).replaceAll('/', sep);
    if (!(await isFile(file))) continue;
    return /\.exe$/i.test(file) ? { file, args: [] } : { file: process.execPath, args: [file] };
  }
  return null;
}

export interface RunRequest {
  program: Program;
  args: string[];
  /** Sent through standard input, so other processes cannot read it. */
  input?: string;
  env: NodeJS.ProcessEnv;
  cwd: string;
  signal: AbortSignal;
  outputChars: number;
}
export interface RunResult {
  code: number | null;
  stdout: string;
  /** Only the beginning. It may quote private text and is never logged. */
  stderr: string;
}
/** Runs a program without a shell and stops it together with everything it started. */
export function runProgram(request: RunRequest): Promise<RunResult> {
  const { program, args, input = '', env, cwd, signal, outputChars } = request;
  return new Promise((accept, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const child = spawn(program.file, [...program.args, ...args], {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      // Its own group, so that the whole group can be stopped.
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let failure: Error | null = null;
    const stop = (error: Error) => {
      failure ??= error;
      stopTree(child);
    };
    const abort = () => stop(new Stopped());
    signal.addEventListener('abort', abort, { once: true });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
      if (stdout.length > outputChars) {
        stdout = '';
        stop(new InvalidAnswer('The response exceeded the allowed size.'));
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      if (stderr.length < 20000) stderr += chunk;
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
    child.once('error', (error) => {
      signal.removeEventListener('abort', abort);
      reject(error);
    });
    child.once('close', (code) => {
      signal.removeEventListener('abort', abort);
      if (failure) reject(failure);
      else accept({ code, stdout, stderr });
    });
  });
}
export class Stopped extends Error {}
function stopTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn(
      join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'),
      ['/PID', String(child.pid), '/T', '/F'],
      { windowsHide: true, stdio: 'ignore' },
    ).on('error', () => child.kill('SIGKILL'));
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}
/** An empty folder outside the repository, so no project instructions or settings are loaded. */
export async function inEmptyFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'jobhunt-ai-'));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }
}
