import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Database } from '../database';
import type { Prisma } from '../generated/prisma/client';
import { lockPreparation } from './owner-lock';
import { readQuestionFile, wordingKey } from './question-file';
import { checkQuestions, insertQuestions } from './questions.service';

/** Questions of the project. They come with the app. */
const builtIn = resolve(__dirname, '../../questions');
/** Question files of this computer. Git ignores this folder, so their licences stay private. */
export const ownQuestionFiles = resolve(__dirname, '../../../../storage/questions');
const setting = 'preparation.starter';
const short = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

/**
 * Fills the question bank from files, so that studying works from the first start. A question is
 * offered once: when the owner deletes or changes it, it never comes back. New questions of a
 * file are added at the next start.
 */
@Injectable()
export class StarterService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async fill(ownerId: string, folders = [builtIn, ownQuestionFiles]) {
    let added = 0;
    const unreadable: string[] = [];
    for (const folder of folders)
      for (const name of await questionFiles(folder))
        try {
          added += await this.add(ownerId, readQuestionFile(await readFile(join(folder, name))));
        } catch {
          // One wrong file must not stop the app.
          unreadable.push(name);
        }
    return { added, unreadable };
  }
  private add(ownerId: string, records: unknown[]) {
    return this.db.$transaction(
      async (tx) => {
        await lockPreparation(tx, ownerId);
        const where = { ownerId_key: { ownerId, key: setting } };
        const offered = new Set(offeredIn((await tx.setting.findUnique({ where }))?.value));
        const left = records.filter((record) => !offered.has(short(JSON.stringify(record))));
        if (!left.length) return 0;
        const checked = await checkQuestions(tx, ownerId, left);
        const questions = checked.flatMap(({ status, question }) => {
          if (status !== 'new' || !question) return [];
          // The same question with corrected key points must not appear beside the first one.
          const id = short(wordingKey(question, question.wordings[0]));
          if (offered.has(id)) return [];
          offered.add(id);
          return [{ id: randomUUID(), ...question }];
        });
        checked.forEach(({ status }, index) => {
          if (status !== 'invalid') offered.add(short(JSON.stringify(left[index])));
        });
        if (questions.length) await insertQuestions(tx, ownerId, 'import', questions);
        const value: Prisma.InputJsonValue = { offered: [...offered] };
        await tx.setting.upsert({
          where,
          create: { ownerId, key: setting, value },
          update: { value },
        });
        return questions.length;
      },
      { timeout: 60000 },
    );
  }
}
async function questionFiles(folder: string) {
  const names = await readdir(folder).catch(() => []);
  return names.filter((name) => name.endsWith('.json')).sort();
}
function offeredIn(value: unknown): string[] {
  const list = (value as { offered?: unknown } | null | undefined)?.offered;
  return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
}
