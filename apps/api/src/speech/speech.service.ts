import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileHash, modelBytes, type SpeechModel } from './speech.models';

const silence = 60000;
interface Download {
  model: string;
  received: number;
  stop: AbortController;
}
/**
 * Files of the models that turn speech into text in the browser. They are downloaded only when the
 * owner asks for it. Speech itself never reaches the API.
 */
export class SpeechService implements OnApplicationShutdown {
  private download: Download | null = null;
  private failure: { model: string; message: string } | null = null;
  constructor(
    private readonly folder: string,
    private readonly models: SpeechModel[],
    private readonly fetchFile: typeof fetch = fetch,
    /** `prepared`: tests get a fixed text instead of a real recognition. */
    private readonly engine: 'whisper' | 'prepared' = 'whisper',
  ) {}
  async state() {
    return {
      engine: this.engine,
      models: await Promise.all(
        this.models.map(async (model) => ({
          id: model.id,
          name: model.name,
          source: model.source,
          bytes: modelBytes(model),
          files: model.files.map(({ path, bytes, hash }) => ({
            path,
            bytes,
            hash: 'sha256' in hash ? hash.sha256 : hash.git,
          })),
          installed: this.download?.model !== model.id && (await this.installed(model)),
          received: this.download?.model === model.id ? this.download.received : null,
          error: this.failure?.model === model.id ? this.failure.message : null,
        })),
      ),
    };
  }
  /** Returns at once; the progress is read with `state`. */
  start(id: string) {
    const model = this.find(id);
    if (this.download) throw new ConflictException('Another download is running.');
    this.failure = null;
    const download = { model: id, received: 0, stop: new AbortController() };
    this.download = download;
    void this.run(model, download)
      .catch((error: unknown) => {
        if (!download.stop.signal.aborted)
          this.failure = {
            model: id,
            message:
              error instanceof BrokenFile
                ? 'A downloaded file does not match its checksum and was removed. Try again.'
                : 'The download stopped. Check the internet connection and free disk space, then try again.',
          };
      })
      .finally(() => (this.download = null));
    return { started: true };
  }
  /** Stops a running download and deletes the files of the model. */
  async remove(id: string) {
    const model = this.find(id);
    if (this.download?.model === id) this.download.stop.abort();
    while (this.download?.model === id) await new Promise((done) => setTimeout(done, 20));
    this.failure = null;
    await rm(join(this.folder, model.id), { recursive: true, force: true });
    return { deleted: true };
  }
  /** The place of one listed file; any other name is refused. */
  async file(id: string, path: string) {
    const model = this.models.find((item) => item.id === id);
    const file = model?.files.find((item) => item.path === path);
    if (!model || !file || !(await this.complete(model, file)))
      throw new NotFoundException('File not found.');
    return { path: this.place(model, file.path), bytes: file.bytes };
  }
  onApplicationShutdown() {
    this.download?.stop.abort();
  }
  private find(id: string) {
    const model = this.models.find((item) => item.id === id);
    if (!model) throw new BadRequestException('Unknown model.');
    return model;
  }
  private place = (model: SpeechModel, path: string) => join(this.folder, model.id, path);
  private async complete(model: SpeechModel, file: SpeechModel['files'][number]) {
    const found = await stat(this.place(model, file.path)).catch(() => null);
    return !!found?.isFile() && found.size === file.bytes;
  }
  private async installed(model: SpeechModel) {
    for (const file of model.files) if (!(await this.complete(model, file))) return false;
    return true;
  }
  private async run(model: SpeechModel, download: Download) {
    for (const file of model.files) {
      // A file gets its name only after its checksum matched, so a named file is never repeated.
      if (await this.complete(model, file)) {
        download.received += file.bytes;
        continue;
      }
      const target = this.place(model, file.path);
      const part = `${target}.part`;
      await mkdir(dirname(target), { recursive: true });
      try {
        await this.fetchTo(part, `${model.download}/${file.path}`, file, download);
        await rename(part, target);
      } finally {
        await rm(part, { force: true });
      }
    }
  }
  private async fetchTo(
    part: string,
    url: string,
    file: SpeechModel['files'][number],
    download: Download,
  ) {
    const { stop } = download;
    const quiet = new AbortController();
    let timer = setTimeout(() => quiet.abort(), silence);
    const signal = AbortSignal.any([stop.signal, quiet.signal]);
    const { hash, expected } = fileHash(file);
    let size = 0;
    const check = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        clearTimeout(timer);
        timer = setTimeout(() => quiet.abort(), silence);
        size += chunk.length;
        download.received += chunk.length;
        if (size > file.bytes) return done(new BrokenFile());
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      const response = await this.fetchFile(url, { signal, credentials: 'omit' });
      if (!response.ok || !response.body) throw new Error(`Status ${response.status}`);
      await pipeline(
        Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
        check,
        createWriteStream(part),
        { signal },
      );
      if (size !== file.bytes || hash.digest('hex') !== expected) throw new BrokenFile();
    } finally {
      clearTimeout(timer);
    }
  }
}
class BrokenFile extends Error {}
