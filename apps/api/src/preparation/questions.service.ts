import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Prisma, Question, QuestionVariant } from '../generated/prisma/client';
import { lockPreparation } from './owner-lock';
import {
  bulkInput,
  questionFilter,
  questionInput,
  questionList,
  type QuestionFilter,
  type QuestionInput,
} from './preparation.domain';
import { checkRecords, questionFile, readQuestionFile, wordingKey } from './question-file';

type Transaction = Prisma.TransactionClient;
const pageSize = 50;
const variants = { orderBy: { position: 'asc' as const } };
const contract = (row: Question & { variants: QuestionVariant[] }) => ({
  id: row.id,
  technologyId: row.technologyId,
  level: row.level,
  language: row.language,
  state: row.state,
  origin: row.origin,
  wordings: row.variants.map((variant) => variant.text),
  keyPoints: row.keyPoints,
  sourceUrl: row.sourceUrl,
  version: row.version,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});
const matching = (ownerId: string, filter: QuestionFilter): Prisma.QuestionWhereInput => ({
  ownerId,
  technologyId: filter.technologyId || undefined,
  level: filter.level || undefined,
  language: filter.language || undefined,
  state: filter.state || undefined,
  variants: filter.q ? { some: { text: { contains: filter.q, mode: 'insensitive' } } } : undefined,
});

@Injectable()
export class QuestionsService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async list(ownerId: string, query: unknown) {
    const { page, ...filter } = parse(questionList, query);
    const where = matching(ownerId, filter);
    const [items, total] = await this.db.$transaction([
      this.db.question.findMany({
        where,
        include: { variants },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.question.count({ where }),
    ]);
    return { items: items.map(contract), total, page, pageSize };
  }
  async question(ownerId: string, id: string) {
    const row = await this.db.question.findFirst({
      where: { id, ownerId },
      include: { variants },
    });
    if (!row) throw new NotFoundException('Question not found.');
    return contract(row);
  }
  async create(ownerId: string, body: unknown) {
    const question = parse(questionInput, body);
    const id = randomUUID();
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      await checkQuestion(tx, ownerId, question);
      await insertQuestions(tx, ownerId, 'manual', [{ id, ...question }]);
    });
    return this.question(ownerId, id);
  }
  async update(ownerId: string, id: string, body: unknown) {
    const { version, ...question } = parse(
      questionInput.extend({ version: z.number().int().positive() }),
      body,
    );
    const { wordings, ...fields } = question;
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      if (!(await tx.question.findFirst({ where: { id, ownerId } })))
        throw new NotFoundException('Question not found.');
      await checkQuestion(tx, ownerId, question, id);
      const changed = await tx.question.updateMany({
        where: { id, ownerId, version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException('This question changed in another window. Reload the page.');
      // An edited wording is still the one that was shown last time.
      const review = await tx.questionReview.findUnique({ where: { questionId: id } });
      const shown = review?.lastWording
        ? await tx.questionVariant.findFirst({
            where: { questionId: id, text: review.lastWording },
          })
        : null;
      const edited = shown && wordings[shown.position - 1];
      if (edited && !wordings.includes(shown.text))
        await tx.questionReview.update({
          where: { questionId: id },
          data: { lastWording: edited },
        });
      // A wording keeps its record while its place in the list stays the same.
      for (const [index, text] of wordings.entries()) {
        const position = index + 1;
        await tx.questionVariant.upsert({
          where: { questionId_position: { questionId: id, position } },
          update: { text },
          create: { questionId: id, position, text },
        });
      }
      await tx.questionVariant.deleteMany({
        where: { questionId: id, position: { gt: wordings.length } },
      });
    });
    return this.question(ownerId, id);
  }
  async remove(ownerId: string, id: string) {
    const removed = await this.db.question.deleteMany({ where: { id, ownerId } });
    if (!removed.count) throw new NotFoundException('Question not found.');
    return { ok: true };
  }
  async bulk(ownerId: string, body: unknown) {
    const { action, target } = parse(bulkInput, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const where: Prisma.QuestionWhereInput =
        'ids' in target ? { ownerId, id: { in: target.ids } } : matching(ownerId, target.filter);
      if ('filter' in target && (await tx.question.count({ where })) !== target.total)
        throw new ConflictException('The list changed. Check it and try again.');
      const { count } =
        action === 'delete'
          ? await tx.question.deleteMany({ where })
          : await tx.question.updateMany({
              where: { AND: [where, { state: 'draft' }] },
              data: { state: 'approved', version: { increment: 1 } },
            });
      return { count };
    });
  }
  async exportFile(ownerId: string, query: unknown) {
    const rows = await this.db.question.findMany({
      where: matching(ownerId, parse(questionFilter, query)),
      include: { variants, technology: { select: { key: true } } },
      orderBy: [
        { technology: { position: 'asc' } },
        { level: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    return questionFile(
      rows.map((row) => ({
        technology: row.technology.key,
        level: row.level,
        language: row.language,
        state: row.state,
        wordings: row.variants.map((variant) => variant.text),
        keyPoints: row.keyPoints,
        sourceUrl: row.sourceUrl,
      })),
    );
  }
  /** Reports what an import would do. Saves nothing. */
  async preview(ownerId: string, file?: Express.Multer.File) {
    const records = await checkQuestions(this.db, ownerId, readQuestionFile(fileContent(file)));
    return records.map(({ question, ...record }) => ({
      ...record,
      technologyId: question?.technologyId ?? null,
      level: question?.level ?? null,
      language: question?.language ?? null,
      state: question?.state ?? null,
    }));
  }
  /** Saves all records or none. `partial` is the owner's consent to leave out the unusable ones. */
  async importFile(ownerId: string, file: Express.Multer.File | undefined, partial: boolean) {
    const content = readQuestionFile(fileContent(file));
    return this.db.$transaction(
      async (tx) => {
        await lockPreparation(tx, ownerId);
        const records = await checkQuestions(tx, ownerId, content);
        const questions = records.flatMap(({ status, question }) =>
          status === 'new' && question ? [{ id: randomUUID(), ...question }] : [],
        );
        const skipped = records.length - questions.length;
        if (!questions.length)
          throw new BadRequestException('There are no new questions in this file.');
        if (skipped && !partial)
          throw new BadRequestException(
            'Some questions cannot be imported. Confirm importing the rest.',
          );
        await insertQuestions(tx, ownerId, 'import', questions);
        return { created: questions.length, skipped };
      },
      { timeout: 30000 },
    );
  }
}
function fileContent(file?: Express.Multer.File) {
  if (!file) throw new BadRequestException('Choose a JSON file.');
  return file.buffer;
}
/** Compares records of a file with the catalog and the bank of the owner. */
export async function checkQuestions(db: Transaction, ownerId: string, records: unknown[]) {
  const technologies = await db.technology.findMany({
    where: { ownerId },
    select: { id: true, key: true },
  });
  return checkRecords(
    records,
    new Map(technologies.map((technology) => [technology.key, technology.id])),
    await savedWordings(db, { ownerId }),
  );
}
async function savedWordings(db: Transaction, question: Prisma.QuestionWhereInput) {
  const rows = await db.questionVariant.findMany({
    where: { question },
    select: { text: true, question: { select: { technologyId: true, language: true } } },
  });
  return new Set(rows.map((row) => wordingKey(row.question, row.text)));
}
async function checkQuestion(
  tx: Transaction,
  ownerId: string,
  question: QuestionInput,
  id?: string,
) {
  const { technologyId, language } = question;
  if (!(await tx.technology.count({ where: { id: technologyId, ownerId } })))
    throw new NotFoundException('Technology not found.');
  const saved = await savedWordings(tx, { ownerId, technologyId, language, id: { not: id } });
  if (question.wordings.some((wording) => saved.has(wordingKey(question, wording))))
    throw new ConflictException('This question is already saved.');
}
export async function insertQuestions(
  tx: Transaction,
  ownerId: string,
  origin: Question['origin'],
  questions: (QuestionInput & { id: string })[],
) {
  const now = Date.now();
  await tx.question.createMany({
    data: questions.map(({ id, technologyId, level, language, state, ...rest }, index) => ({
      id,
      ownerId,
      technologyId,
      level,
      language,
      state,
      origin,
      keyPoints: rest.keyPoints,
      sourceUrl: rest.sourceUrl,
      // Studying follows this order inside a topic.
      createdAt: new Date(now + index),
    })),
  });
  await tx.questionVariant.createMany({
    data: questions.flatMap(({ id, wordings }) =>
      wordings.map((text, index) => ({ questionId: id, position: index + 1, text })),
    ),
  });
}
