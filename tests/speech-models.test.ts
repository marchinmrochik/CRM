import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modelBytes, speechModels, type SpeechModel } from '../apps/api/src/speech/speech.models';
import { SpeechService } from '../apps/api/src/speech/speech.service';

const small = Buffer.from('{"synthetic":true}');
const large = Buffer.from('synthetic weights '.repeat(500));
const model: SpeechModel = {
  id: 'one',
  name: 'One',
  source: 'https://example.invalid/one',
  download: 'https://example.invalid/one/revision',
  files: [
    {
      path: 'config.json',
      bytes: small.length,
      hash: {
        git: createHash('sha1').update(`blob ${small.length}\0`).update(small).digest('hex'),
      },
    },
    {
      path: 'onnx/weights.onnx',
      bytes: large.length,
      hash: { sha256: createHash('sha256').update(large).digest('hex') },
    },
  ],
};
let folder: string;
beforeEach(async () => (folder = await mkdtemp(join(tmpdir(), 'speech-'))));
afterEach(() => rm(folder, { recursive: true, force: true }));
const files = { 'config.json': small, 'onnx/weights.onnx': large } as Record<string, Buffer>;
const source = (change: Record<string, Buffer> = {}) =>
  vi.fn(async (url: string | URL | Request) => {
    const path = String(url).replace(`${model.download}/`, '');
    return new Response(new Uint8Array({ ...files, ...change }[path]));
  });
const service = (get: ReturnType<typeof source>) =>
  new SpeechService(folder, [model, { ...model, id: 'two' }], get as unknown as typeof fetch);
const only = async (speech: SpeechService) => (await speech.state()).models[0];
const ended = async (speech: SpeechService) => {
  await vi.waitFor(async () => expect((await only(speech)).received).toBeNull());
  return only(speech);
};

describe('speech models', () => {
  it('are fixed to one revision and have a hash and a size for every file', () => {
    for (const item of speechModels) {
      expect(item.download).toMatch(/^https:\/\/huggingface\.co\/.+\/resolve\/[0-9a-f]{40}$/);
      expect(new Set(item.files.map(({ path }) => path)).size).toBe(item.files.length);
      for (const { path, bytes, hash } of item.files) {
        expect(path).toMatch(/^[\w/]+\.(json|onnx)$/);
        expect(bytes).toBeGreaterThan(0);
        if ('sha256' in hash) expect(hash.sha256).toMatch(/^[0-9a-f]{64}$/);
        else expect(hash.git).toMatch(/^[0-9a-f]{40}$/);
      }
    }
  });
  it('download nothing until the owner asks and then serve only the listed files', async () => {
    const get = source();
    const speech = service(get);
    expect(await only(speech)).toMatchObject({ installed: false, received: null, error: null });
    await expect(speech.file('one', 'config.json')).rejects.toThrow('File not found.');
    expect(get).not.toHaveBeenCalled();

    expect(speech.start('one')).toEqual({ started: true });
    expect(() => speech.start('two')).toThrow('Another download is running.');
    expect(await ended(speech)).toMatchObject({
      installed: true,
      error: null,
      bytes: modelBytes(model),
    });
    const { path } = await speech.file('one', 'onnx/weights.onnx');
    expect(await readFile(path)).toEqual(large);
    for (const name of ['../one/config.json', 'other.json', 'onnx', 'config.json.part'])
      await expect(speech.file('one', name)).rejects.toThrow('File not found.');
    await expect(speech.file('..', 'config.json')).rejects.toThrow('File not found.');

    await speech.remove('one');
    expect(await only(speech)).toMatchObject({ installed: false });
    expect(await readdir(folder)).toEqual([]);
    expect(() => speech.start('three')).toThrow('Unknown model.');
    await expect(speech.remove('../one')).rejects.toThrow('Unknown model.');
  });
  it.each([
    ['another content', Buffer.from(large).fill('x', 0, 1)],
    ['a longer file', Buffer.concat([large, small])],
    ['a shorter file', large.subarray(1)],
  ])('refuse %s and keep no part of it', async (_, changed) => {
    const speech = service(source({ 'onnx/weights.onnx': changed }));
    speech.start('one');
    expect(await ended(speech)).toMatchObject({
      installed: false,
      error: expect.stringContaining('does not match its checksum'),
    });
    expect(await readdir(join(folder, 'one/onnx'))).toEqual([]);
    expect(await readdir(join(folder, 'one'))).toContain('config.json');
  });
  it('continue after a failure without loading finished files again', async () => {
    const get = source();
    get.mockImplementationOnce(async () => new Response(new Uint8Array(small)));
    get.mockImplementationOnce(async () => new Response('busy', { status: 503 }));
    const speech = service(get);
    speech.start('one');
    expect(await ended(speech)).toMatchObject({
      installed: false,
      error: expect.stringContaining('The download stopped.'),
    });
    speech.start('one');
    expect(await ended(speech)).toMatchObject({ installed: true, error: null });
    expect(get.mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual([
      'config.json',
      'weights.onnx',
      'weights.onnx',
    ]);
  });
  it('stop on request without an error and leave no files', async () => {
    const get = source();
    get.mockImplementation(
      (async (_: string, { signal }: RequestInit) =>
        new Promise((_done, fail) =>
          signal!.addEventListener('abort', () => fail(new Error('aborted'))),
        )) as never,
    );
    const speech = service(get);
    speech.start('one');
    await vi.waitFor(() => expect(get).toHaveBeenCalled());
    expect(await only(speech)).toMatchObject({ received: 0, installed: false });
    await speech.remove('one');
    expect(await only(speech)).toMatchObject({ received: null, error: null, installed: false });
    expect(await readdir(folder)).toEqual([]);
  });
  it('do not count a cut file as installed', async () => {
    const speech = service(source());
    speech.start('one');
    await ended(speech);
    await writeFile(join(folder, 'one/config.json'), 'cut');
    expect((await only(speech)).installed).toBe(false);
  });
});
