import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { outputJsonSchema } from '../apps/api/src/ai/output-schema';
import type { AiRequest } from '../apps/api/src/ai/provider';
import { ClaudeCliProvider } from '../apps/api/src/ai/providers/cli/claude-cli';
import { failureOf } from '../apps/api/src/ai/providers/cli/cli-provider';
import { CodexCliProvider } from '../apps/api/src/ai/providers/cli/codex-cli';
import { findProgram } from '../apps/api/src/ai/providers/cli/program';
import { firstRequest } from '../apps/api/src/ai/providers/cli/stand-in';
import { runAiTask } from '../apps/api/src/ai/runner';
import { answerGrade } from '../apps/api/src/ai/tasks/answer-grade';
import { nextStep, recommendedRouting, type ProviderInfo } from '../apps/web/lib/ai-settings';
import { aiRoutingSchema } from '../apps/api/src/ai/routing';
import { aiTasks } from '../apps/api/src/ai/tasks';

const windows = process.platform === 'win32';
const secrets = {
  POSTGRES_PASSWORD: 'private-database',
  RUNTIME_DATABASE_PASSWORD: 'private-runtime',
  SESSION_SECRET: 'private-session',
  OWNER_PASSWORD: 'private-owner',
  REDIS_PASSWORD: 'private-redis',
  ANTHROPIC_API_KEY: 'private-anthropic',
  OPENAI_API_KEY: 'private-openai',
  CODEX_API_KEY: 'private-codex',
};
const programs = {
  claude: {
    Provider: ClaudeCliProvider,
    script: 'node_modules/@anthropic-ai/claude-code/cli.js',
    request: { messages: [], tools: [{ name: 'StructuredOutput' }] },
    dangerous: [{ messages: [], tools: [{ name: 'StructuredOutput' }, { name: 'Read' }] }],
    success: (answer: unknown) => ({
      stdout: JSON.stringify({
        is_error: false,
        result: '',
        structured_output: answer,
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 200,
          cache_read_input_tokens: 3000,
          output_tokens: 50,
          service_tier: 'standard',
        },
      }),
    }),
    failure: (message: string) => ({
      code: 1,
      // A failed run of the real program also says "success" here.
      stdout: JSON.stringify({ is_error: true, subtype: 'success', result: message }),
    }),
    unusable: [
      { stdout: JSON.stringify({ is_error: false, result: 'text only' }) },
      { stdout: JSON.stringify({ is_error: false, result: '', structured_output: null }) },
    ],
    notSignedIn: 'Not logged in · Please run /login',
    limit: 'API Error: Request rejected (429)',
    unreachable: 'API Error: Connection refused (ECONNREFUSED)',
  },
  codex: {
    Provider: CodexCliProvider,
    script: 'node_modules/@openai/codex/bin/codex.js',
    request: {
      tools: [],
      input: [
        {
          type: 'additional_tools',
          tools: [
            {
              name: 'functions',
              tools: [{ name: 'exec', description: 'Run\n\n### `apply_patch`\nEdit' }],
            },
          ],
        },
        { type: 'message', content: [{ text: '<tools>\n- message_user: Ask.\n</tools>' }] },
      ],
    },
    dangerous: [
      { input: [], tools: [{ name: 'shell' }] },
      { input: [], tools: [{ type: 'web_search' }] },
      {
        input: [
          {
            type: 'additional_tools',
            tools: [
              {
                name: 'functions',
                tools: [{ name: 'exec', description: '### `view_image`\nOpens a file' }],
              },
            ],
          },
        ],
      },
      { input: [{ content: [{ text: '<tools>\nNamespaces:\n- files: Read.\n</tools>' }] }] },
    ],
    success: (answer: unknown) => ({
      stdout: [
        '{"type":"thread.started"}',
        JSON.stringify({
          type: 'item.completed',
          item: { type: 'agent_message', text: JSON.stringify(answer) },
        }),
        JSON.stringify({
          type: 'turn.completed',
          usage: { input_tokens: 3210, cached_input_tokens: 3000, output_tokens: 50 },
        }),
      ].join('\n'),
    }),
    failure: (message: string) => ({
      code: 1,
      stdout: JSON.stringify({ type: 'turn.failed', error: { message } }),
    }),
    unusable: [
      { stdout: '{"type":"turn.completed"}' },
      {
        stdout:
          '{"type":"item.completed","item":{"type":"agent_message","text":"Sure!"}}\n{"type":"turn.completed"}',
      },
    ],
    notSignedIn: 'unexpected status 401 Unauthorized',
    limit: 'You’ve hit your usage limit. Try again later.',
    unreachable: 'We’re currently experiencing high demand',
  },
};
let folder: string;
beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'fake-cli-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

describe.each(['claude', 'codex'] as const)('%s', (name) => {
  const { Provider, script, ...kit } = programs[name];
  const home = () => join(folder, script, '..');
  const env = () => ({
    ...process.env,
    ...secrets,
    HOME: folder,
    USERPROFILE: folder,
    APPDATA: folder,
    PATH: [folder, windows ? process.env.SystemRoot : '/usr/bin'].join(delimiter),
  });
  const plan = (value: object) =>
    writeFileSync(
      join(home(), 'plan.json'),
      JSON.stringify({ program: name, signedIn: true, request: kit.request, ...value }),
    );
  /** The way npm installs a program: a link, or on Windows a batch file. */
  const install = (value: object = {}) => {
    mkdirSync(home(), { recursive: true });
    copyFileSync(resolve('tests/fake-cli.mjs'), join(folder, script.replace('.js', '.mjs')));
    const target = join(folder, script);
    writeFileSync(
      target,
      `#!${process.execPath}\nimport(${JSON.stringify('./' + script.split('/').at(-1)!.replace('.js', '.mjs'))});\n`,
    );
    chmodSync(target, 0o755);
    if (windows)
      writeFileSync(
        join(folder, `${name}.cmd`),
        `@ECHO off\r\n"%_prog%"  "%dp0%\\${script.replaceAll('/', '\\')}" %*\r\n`,
      );
    else symlinkSync(target, join(folder, name));
    plan(value);
  };
  const calls = () =>
    readFileSync(join(home(), 'calls.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as {
            kind: string;
            args: string[];
            input: string;
            env: Record<string, string>;
            cwd: string;
            files: Record<string, string>;
          },
      );
  const provider = async () => {
    const created = new Provider({ env: env(), platform: process.platform });
    await created.refresh();
    return created;
  };
  const request = (change: Partial<AiRequest> = {}): AiRequest => ({
    task: 'answer.grade',
    instructions: 'Synthetic instructions with a private-looking word',
    input: '{"text":"Synthetic vacancy text"}',
    schema: outputJsonSchema(answerGrade.output),
    model: '',
    outputTokens: 100,
    signal: new AbortController().signal,
    ...change,
  });

  it('returns the structured answer and gives the program nothing private', async () => {
    install(kit.success({ ok: true }));
    const ready = await provider();
    expect([ready.status(), ready.version()]).toEqual(['ready', '9.8.7']);
    expect(await ready.generate(request({ model: 'some-model' }))).toEqual({ ok: true });

    const all = calls();
    const real = all.at(-1)!;
    expect(all.map((call) => call.kind)).toEqual([
      'version',
      'sign-in',
      'check',
      'check',
      'request',
    ]);
    expect(real.input).toContain('Synthetic instructions');
    expect(real.input).toContain('Synthetic vacancy text');
    expect(real.args).toContain('--model=some-model');
    for (const call of all) {
      expect(call.args.join('\n')).not.toMatch(/Synthetic/);
      expect(JSON.stringify(call.env)).not.toContain('private-');
      // A new empty folder that is gone afterwards.
      expect(call.cwd).toContain('jobhunt-ai-');
      expect(existsSync(call.cwd)).toBe(false);
      expect(Object.keys(call.files)).toEqual(
        name === 'codex' && ['check', 'request'].includes(call.kind) ? ['schema.json'] : [],
      );
    }
    if (name === 'codex') expect(real.files['schema.json']).toContain('covered');
    else expect(real.args[real.args.indexOf('--json-schema') + 1]).toContain('covered');
    if (name === 'claude') expect(real.args[real.args.indexOf('--tools') + 1]).toBe('');
    else expect(real.args.join(' ')).toContain('--disable shell_tool --disable unified_exec');
  });
  it('is not installed, not signed in, or unsupported', async () => {
    mkdirSync(home(), { recursive: true });
    const missing = await provider();
    expect(missing.status()).toBe('not_installed');
    await expect(missing.generate(request())).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });

    install({ signedIn: false });
    const signedOut = await provider();
    expect(signedOut.status()).toBe('not_signed_in');
    expect(calls().some((call) => call.kind === 'request')).toBe(false);
    plan({ ...kit.success({ ok: true }) });
    await signedOut.refresh();
    expect(signedOut.status()).toBe('ready');

    plan({ rejectsArguments: true });
    const other = await provider();
    expect(other.status()).toBe('unsupported');
    await expect(other.generate(request())).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    plan({ version: 'no version' });
    expect((await provider()).status()).toBe('unsupported');
  });
  it('refuses to run when the model would get tools that read files or run commands', async () => {
    install();
    for (const dangerous of kit.dangerous) {
      plan({ request: dangerous, ...kit.success({ ok: true }) });
      const unsafe = await provider();
      expect(unsafe.status()).toBe('unsafe');
      await expect(unsafe.generate(request())).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    }
    expect(calls().some((call) => call.kind === 'request')).toBe(false);

    // Another model can get other tools, so it is checked on its own.
    plan(kit.success({ ok: true }));
    const checked = await provider();
    plan({ request: kit.dangerous[0], ...kit.success({ ok: true }) });
    expect(await checked.generate(request())).toEqual({ ok: true });
    await expect(checked.generate(request({ model: 'other' }))).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
    });
  });
  it('reports what an answer cost, and nothing when the program does not count', async () => {
    install(kit.success({ ok: true }));
    const used = await provider();
    const costs: unknown[] = [];
    const onUsage = (usage: unknown) => void costs.push(usage);
    await used.generate(request({ onUsage }));
    expect(costs).toEqual([{ inputTokens: 3210, outputTokens: 50 }]);
    plan(kit.failure(kit.limit));
    await expect(used.generate(request({ onUsage }))).rejects.toMatchObject({ code: 'AI_LIMIT' });
    plan({ stdout: 'not json', code: 1 });
    await expect(used.generate(request({ onUsage }))).rejects.toBeTruthy();
    expect(costs).toHaveLength(1);
  });
  it('turns the messages of the program into known failures', async () => {
    install();
    const cases = [
      [kit.limit, 'AI_LIMIT', 'ready'],
      [kit.unreachable, 'AI_UNAVAILABLE', 'ready'],
      ['Something else', 'AI_FAILED', 'ready'],
      [kit.notSignedIn, 'AI_NOT_CONFIGURED', 'not_signed_in'],
    ] as const;
    const used = await provider();
    for (const [message, code, status] of cases) {
      plan(kit.failure(message));
      await expect(used.generate(request())).rejects.toMatchObject({ code });
      expect(used.status()).toBe(status);
    }
  });
  it('rejects an answer without the structure and a silent crash', async () => {
    install();
    const used = await provider();
    for (const unusable of kit.unusable) {
      plan(unusable);
      await expect(used.generate(request())).rejects.toThrow(/structured answer|valid JSON/);
    }
    plan({ code: 3, stderr: 'Broken' });
    await expect(used.generate(request())).rejects.toMatchObject({ code: 'AI_FAILED' });
    // A name that looks like an option never reaches the program.
    await expect(used.generate(request({ model: '--add-dir=/' }))).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
    });
  });
  it('stops an oversized answer', async () => {
    install({ answer: 'huge' });
    await expect((await provider()).generate(request())).rejects.toThrow('allowed size');
  });
  it('stops the program with everything it started when the time is over', async () => {
    install({ answer: 'hang' });
    const used = await provider();
    const task = { ...answerGrade, limits: { ...answerGrade.limits, seconds: 3 } };
    const route = {
      provider: `${name}-cli` as const,
      model: '',
      fallback: null,
    };
    await expect(
      runAiTask(
        task,
        { question: 'One?', level: 'junior', keyPoints: ['A'], answer: 'B' },
        {
          route,
          fallbackRule: 'ask',
          contacts: {},
          providers: { [route.provider]: used },
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    const pids = readFileSync(join(home(), 'pids'), 'utf8').split(' ').map(Number);
    expect(pids).toHaveLength(2);
    const alive = (pid: number) => {
      try {
        process.kill(pid, 0);
        // A stopped process stays in the list until its parent has read its result.
        return windows || !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8'));
      } catch {
        return false;
      }
    };
    await expect.poll(() => pids.some(alive), { timeout: 5000 }).toBe(false);
  });
});

describe('the program behind a batch file of npm', () => {
  const shim = (text: string) => writeFileSync(join(folder, 'tool.cmd'), text);
  const find = (extra: NodeJS.ProcessEnv = {}) =>
    findProgram('tool', { env: { Path: folder, ...extra }, platform: 'win32' });
  it('is started directly, a script with the Node.js of the app', async () => {
    mkdirSync(join(folder, 'node_modules/tool/bin'), { recursive: true });
    writeFileSync(join(folder, 'node_modules/tool/bin/tool.js'), '');
    writeFileSync(join(folder, 'node.exe'), '');
    shim(
      'IF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%_prog%"  "%dp0%\\node_modules\\tool\\bin\\tool.js" %*',
    );
    expect(await find()).toEqual({
      file: process.execPath,
      args: [join(folder, 'node_modules/tool/bin/tool.js')],
    });
    writeFileSync(join(folder, 'node_modules/tool/bin/tool.exe'), '');
    shim('"%~dp0\\node_modules\\tool\\bin\\tool.exe"   %*');
    expect(await find()).toEqual({
      file: join(folder, 'node_modules/tool/bin/tool.exe'),
      args: [],
    });
  });
  it('is not guessed when the file names something else', async () => {
    expect(await find()).toBeNull();
    shim('powershell -Command "do something" %*');
    expect(await find()).toBeNull();
    shim('"%dp0%\\missing.exe" %*');
    expect(await find()).toBeNull();
  });
  it('is found in the usual folders outside PATH, an executable before a batch file', async () => {
    mkdirSync(join(folder, 'roaming/npm'), { recursive: true });
    writeFileSync(join(folder, 'roaming/npm/tool.exe'), '');
    const extra = { Path: '', APPDATA: join(folder, 'roaming'), USERPROFILE: join(folder, 'home') };
    expect((await find(extra))?.file).toBe(join(folder, 'roaming/npm/tool.exe'));
    mkdirSync(join(folder, 'home/.local/bin'), { recursive: true });
    writeFileSync(join(folder, 'home/.local/bin/tool.exe'), '');
    expect((await find(extra))?.file).toBe(join(folder, 'home/.local/bin/tool.exe'));
  });
});
it('a status of the service is used before the words of a message', () => {
  expect(failureOf('text', 401).code).toBe('AI_NOT_CONFIGURED');
  expect(failureOf('text', 429).code).toBe('AI_LIMIT');
  expect(failureOf('text', 529).code).toBe('AI_UNAVAILABLE');
  expect(failureOf('Claude usage limit reached').code).toBe('AI_LIMIT');
  expect(failureOf('').code).toBe('AI_FAILED');
});

describe('the stand-in for the service', () => {
  const body = JSON.stringify({ messages: ['Check'], tools: [] });
  const send = (address: string, data: Uint8Array, encoding: string) =>
    fetch(address, {
      method: 'POST',
      body: data as BodyInit,
      headers: { 'Content-Encoding': encoding },
    });
  it('reads compressed requests and refuses a web socket at once', async () => {
    let refused = 0;
    expect(
      await firstRequest(async (address) => {
        refused = (await fetch(address)).status;
        await fetch(address, { method: 'POST', body: 'not a request' });
        await send(address, zstdCompressSync(body), 'zstd');
      }),
    ).toEqual(JSON.parse(body));
    expect(refused).toBe(426);
    expect(await firstRequest((address) => send(address, gzipSync(body), 'gzip'))).toEqual(
      JSON.parse(body),
    );
  });
  it('returns nothing when the program asks for nothing', async () => {
    expect(await firstRequest(() => Promise.reject(new Error('ended')))).toBeNull();
  });
});
describe('the next step for the owner', () => {
  const step = (id: string, status: string) =>
    nextStep({ id, status, name: '', version: null, check: null });
  it('names a command for each program and nothing for a ready one', () => {
    for (const id of ['claude-cli', 'codex-cli']) {
      expect(step(id, 'ready')).toBeNull();
      for (const status of ['not_installed', 'not_signed_in', 'unsupported', 'unsafe'])
        expect(step(id, status)?.command).toMatch(/claude|codex/);
    }
    expect(step('openai-api', 'not_configured')?.text).toContain('.env');
    expect(step('openai-api', 'needs_model')?.command).toBeUndefined();
    expect(step('openai-api', 'ready')).toBeNull();
  });
});

describe('recommended settings', () => {
  const info = (id: string, status: string): ProviderInfo => ({
    id,
    status,
    name: id,
    version: null,
    check: null,
  });
  const tasks = Object.keys(aiTasks);
  it('gives simple tasks to the quick model and resumes to the strong one', () => {
    const providers = [info('claude-cli', 'ready'), info('codex-cli', 'ready')];
    const routing = recommendedRouting('claude-cli', { tasks, providers });
    const codex = { provider: 'codex-cli', model: '' };
    expect(routing.all).toEqual({ provider: 'claude-cli', model: 'sonnet', fallback: codex });
    expect(routing.tasks['vacancy.parse'].model).toBe('haiku');
    expect(routing.tasks['resume.tailor'].model).toBe('opus');
    expect(routing.tasks).not.toHaveProperty('interview.turn');
    // The server accepts it as it is.
    expect(aiRoutingSchema.parse(routing)).toEqual(routing);
  });
  it('uses the default model of Codex and no second program that is not ready', () => {
    const providers = [info('claude-cli', 'not_signed_in'), info('codex-cli', 'ready')];
    expect(recommendedRouting('codex-cli', { tasks, providers })).toEqual({
      fallbackRule: 'ask',
      all: { provider: 'codex-cli', model: '', fallback: null },
      tasks: {},
    });
  });
});
