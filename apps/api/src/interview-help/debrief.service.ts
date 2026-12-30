import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { interviewDebrief } from '../ai/tasks/interview-debrief';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Prisma } from '../generated/prisma/client';
import { lockPreparation } from '../preparation/owner-lock';
import { maxAnswer } from '../preparation/plan.domain';
import {
  languages,
  maxWordings,
  normalized,
  questionInput,
} from '../preparation/preparation.domain';
import { insertQuestions } from '../preparation/questions.service';
import { questionFinder } from '../preparation/similar-questions';
import { levelInTitle } from '../preparation/vacancy-topics';

const task = interviewDebrief.id as 'interview.debrief';
const maxAsked = 100;
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'));
const asked = z.strictObject({
  question: text(1000).refine(Boolean),
  answer: text(maxAnswer).default(''),
});
const askedList = z.strictObject({ items: z.array(asked).min(1).max(50) });
const reviewInput = z.strictObject({ explainIn: z.enum(languages) });
const bankInput = z.union([
  questionInput
    .pick({ technologyId: true, level: true, language: true, keyPoints: true })
    .extend({ as: z.literal('question') })
    .strict(),
  z.strictObject({ as: z.literal('wording'), questionId: z.uuid() }),
]);
type Transaction = Prisma.TransactionClient;

/** What was asked at a real interview. The owner decides what of it goes to the question bank. */
@Injectable()
export class DebriefService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AiService) private readonly ai: AiService,
  ) {}
  async list(ownerId: string, applicationId: string) {
    const application = await this.application(this.db, ownerId, applicationId);
    const [bank, review] = await Promise.all([
      this.bank(this.db, ownerId),
      this.lastReview(ownerId, applicationId),
    ]);
    return {
      level: levelInTitle(application.vacancy.title),
      summary: review?.summary ?? null,
      items: application.asked.map(({ id, question, answer, questionId }) => {
        // A question that was deleted from the bank can be added again.
        const saved = questionId && bank.has(questionId) ? questionId : null;
        const known = saved ? undefined : bank.find(question);
        return {
          id,
          question,
          answer,
          questionId: saved,
          known: known && {
            questionId: known.id,
            wordings: known.wordings,
            /** The same words are saved already, so there is nothing to add. */
            same: known.wordings.some((wording) => normalized(wording) === normalized(question)),
            room: known.wordings.length < maxWordings,
          },
          review: review?.of(question, answer) ?? null,
        };
      }),
    };
  }
  async add(ownerId: string, applicationId: string, body: unknown) {
    const { items } = parse(askedList, body);
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const application = await this.application(tx, ownerId, applicationId);
      if (application.asked.length + items.length > maxAsked)
        throw new BadRequestException('One application can hold up to 100 questions.');
      // Each question gets its own moment, so the list keeps the order of the entry.
      const now = Date.now();
      await tx.askedQuestion.createMany({
        data: items.map((item, index) => ({
          applicationId,
          ...item,
          createdAt: new Date(now + index),
        })),
      });
    });
    return this.list(ownerId, applicationId);
  }
  async update(ownerId: string, applicationId: string, id: string, body: unknown) {
    const data = parse(asked, body);
    const { count } = await this.db.askedQuestion.updateMany({
      where: { id, applicationId, application: { ownerId } },
      data,
    });
    if (!count) throw new NotFoundException('Question not found.');
    return this.list(ownerId, applicationId);
  }
  async remove(ownerId: string, applicationId: string, id: string) {
    const { count } = await this.db.askedQuestion.deleteMany({
      where: { id, applicationId, application: { ownerId } },
    });
    if (!count) throw new NotFoundException('Question not found.');
    return this.list(ownerId, applicationId);
  }
  async review(ownerId: string, applicationId: string, body: unknown) {
    const { explainIn } = parse(reviewInput, body);
    const application = await this.application(this.db, ownerId, applicationId);
    if (!application.asked.length)
      throw new BadRequestException('Write down at least one question first.');
    const technologies = await this.db.technology.findMany({
      where: { ownerId, hidden: false },
      orderBy: { position: 'asc' },
    });
    const input = {
      title: application.vacancy.title,
      level: levelInTitle(application.vacancy.title),
      explainIn,
      topics: technologies.map((technology) => technology.nameEn),
      questions: application.asked.map(({ question, answer }, index) => ({
        number: index + 1,
        question,
        answer,
      })),
    };
    const content = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    return this.ai.start(ownerId, task, input, {
      targetId: applicationId,
      key: `${applicationId}-${content}`,
    });
  }
  /** Adds one question as a draft that remembers the application, or as a wording of a known one. */
  async toBank(ownerId: string, applicationId: string, id: string, body: unknown) {
    const choice = parse(bankInput, body);
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const application = await this.application(tx, ownerId, applicationId);
      const item = application.asked.find((row) => row.id === id);
      if (!item) throw new NotFoundException('Question not found.');
      const bank = await this.bank(tx, ownerId);
      if (item.questionId && bank.has(item.questionId))
        throw new ConflictException('This question is already in the bank.');
      const known = bank.find(item.question);
      const questionId =
        choice.as === 'wording'
          ? await addWording(tx, known, choice.questionId, item.question)
          : randomUUID();
      if (choice.as === 'question') {
        if (known) throw new ConflictException('A similar question is already in the bank.');
        const { technologyId, level, language, keyPoints } = choice;
        if (!(await tx.technology.count({ where: { id: technologyId, ownerId } })))
          throw new NotFoundException('Technology not found.');
        await insertQuestions(tx, ownerId, 'manual', [
          {
            technologyId,
            level,
            language,
            keyPoints,
            id: questionId,
            wordings: [item.question],
            state: 'draft',
            sourceUrl: null,
          },
        ]);
        await tx.question.update({ where: { id: questionId }, data: { applicationId } });
      }
      await tx.askedQuestion.update({ where: { id }, data: { questionId } });
    });
    return this.list(ownerId, applicationId);
  }

  private async application(db: Transaction, ownerId: string, id: string) {
    const application = await db.application.findFirst({
      where: { id, ownerId },
      include: {
        vacancy: { select: { title: true } },
        asked: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    if (!application) throw new NotFoundException('Application not found.');
    return application;
  }
  /** A review belongs to the words that were sent, so an edited question or answer has none. */
  private async lastReview(ownerId: string, applicationId: string) {
    const run = await this.db.operationRun.findFirst({
      where: { ownerId, kind: task, targetId: applicationId, status: 'succeeded' },
      orderBy: { createdAt: 'desc' },
    });
    const input = interviewDebrief.input.safeParse(run?.input);
    const output = interviewDebrief.output.safeParse(run?.output);
    if (!input.success || !output.success) return null;
    return {
      summary: output.data.summary,
      of: (question: string, answer: string) => {
        const sent = input.data.questions.find(
          (item) => item.question === question && item.answer === answer,
        );
        return output.data.questions.find((item) => item.number === sent?.number);
      },
    };
  }
  private async bank(db: Transaction, ownerId: string) {
    const rows = await db.question.findMany({
      where: { ownerId },
      select: {
        id: true,
        variants: { orderBy: { position: 'asc' }, select: { text: true } },
        technology: { select: { nameEn: true, nameRu: true, nameUk: true } },
      },
    });
    const ids = new Set(rows.map((row) => row.id));
    return {
      has: (id: string) => ids.has(id),
      find: questionFinder(
        rows.map(({ id, variants, technology }) => ({
          id,
          wordings: variants.map((variant) => variant.text),
          topicNames: Object.values(technology),
        })),
      ),
    };
  }
}
async function addWording(
  tx: Transaction,
  known: { id: string; wordings: readonly string[] } | undefined,
  questionId: string,
  question: string,
) {
  if (known?.id !== questionId)
    throw new ConflictException('This question changed in another window. Reload the page.');
  if (known.wordings.some((wording) => normalized(wording) === normalized(question)))
    return questionId;
  if (known.wordings.length >= maxWordings)
    throw new BadRequestException('This question already has three wordings.');
  await tx.questionVariant.create({
    data: { questionId, position: known.wordings.length + 1, text: question },
  });
  await tx.question.update({ where: { id: questionId }, data: { version: { increment: 1 } } });
  return questionId;
}
