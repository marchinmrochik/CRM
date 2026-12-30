import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { answerGrade } from '../ai/tasks/answer-grade';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Prisma } from '../generated/prisma/client';
import { lockPreparation } from './owner-lock';
import { draftInput } from './plan.domain';
import { nextWording, type Grade } from './repetition';

const task = answerGrade.id as 'answer.grade';
type Shown = Pick<z.infer<typeof draftInput>, 'questionId' | 'version' | 'repetition'>;
/** A check belongs to one repetition of one revision of a question. */
const checkTarget = ({ questionId, version, repetition }: Shown) =>
  `${questionId}-${version}-${repetition}`;

/** Keeps the answer that the owner is writing and lets AI compare it with the key points. */
@Injectable()
export class AnswerCheckService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AiService) private readonly ai: AiService,
  ) {}
  async saveDraft(ownerId: string, body: unknown) {
    await this.keep(ownerId, parse(draftInput, body));
    return { ok: true };
  }
  /** The answer is saved first, so it stays whatever happens to the check. */
  async check(ownerId: string, body: unknown) {
    const shown = parse(draftInput, body);
    if (!shown.answer) throw new BadRequestException('Write an answer first.');
    const { level, keyPoints, variants, review } = await this.keep(ownerId, shown);
    const targetId = checkTarget(shown);
    return this.ai.start(
      ownerId,
      task,
      {
        question: nextWording(
          variants.map((variant) => variant.text),
          review?.lastWording ?? null,
        ),
        level,
        keyPoints,
        answer: shown.answer,
      },
      {
        targetId,
        key: `${targetId}-${createHash('sha256').update(shown.answer).digest('hex')}`,
      },
    );
  }
  private keep(ownerId: string, { answer, ...shown }: z.infer<typeof draftInput>) {
    const { questionId, version, repetition } = shown;
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const question = await tx.question.findFirst({
        where: { id: questionId, ownerId, state: 'approved' },
        include: { variants: { orderBy: { position: 'asc' } }, review: true },
      });
      if (!question) throw new NotFoundException('Question not found.');
      if (question.version !== version || (question.review?.repetitions ?? 0) !== repetition)
        throw new ConflictException('This question changed in another window. Reload the page.');
      const draft = { ownerId, repetition, answer };
      await tx.answerDraft.upsert({
        where: { questionId },
        create: { questionId, ...draft },
        update: draft,
      });
      return question;
    });
  }
}
/**
 * What a finished check adds to a recorded answer. A check of another answer or question adds
 * nothing. The owner has the last word: an answer that the owner calls easy lacks no key points.
 */
export async function checkResult(
  tx: Prisma.TransactionClient,
  ownerId: string,
  shown: Shown & { answer: string; grade: Grade; checkId: string | null },
): Promise<{ gradedBy: 'owner' | 'ai'; missed: string[] }> {
  const run =
    shown.checkId &&
    (await tx.operationRun.findFirst({
      where: {
        id: shown.checkId,
        ownerId,
        kind: task,
        status: 'succeeded',
        targetId: checkTarget(shown),
      },
    }));
  if (!run) return { gradedBy: 'owner', missed: [] };
  const { answer, keyPoints } = answerGrade.input.parse(run.input);
  const { grade, missed } = answerGrade.output.parse(run.output);
  if (answer !== shown.answer) return { gradedBy: 'owner', missed: [] };
  return {
    gradedBy: grade === shown.grade ? 'ai' : 'owner',
    missed: shown.grade === 'easy' ? [] : missed.map((number) => keyPoints[number - 1]),
  };
}
