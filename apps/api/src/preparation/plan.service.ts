import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Prisma, QuestionReview, StudyPlan } from '../generated/prisma/client';
import { checkResult } from './answer-check.service';
import { lockPreparation } from './owner-lock';
import {
  answerInput,
  dateDay,
  dayDate,
  dayText,
  describe,
  dueDay,
  maxPlanDays,
  parseDay,
  pauseInput,
  planChange,
  planInput,
  takeTurns,
  today,
  workFor,
  type Card,
  type Day,
  type Plan,
  type PlanInput,
} from './plan.domain';
import { loadReview, nextWording, type Grade } from './repetition';
import { chosenQuestions, planQuestions, StudyService } from './study.service';

type PlanCard = Card & {
  questionId: string;
  technologyId: string;
  lastGrade: Grade;
  /** Key points that the last answer lacked and the question still has. */
  missed: string[];
};
const weakGrades: Grade[] = ['forgot', 'hard'];
const shownWeak = 5;

const isWeak = (card: PlanCard) => weakGrades.includes(card.lastGrade) || card.missed.length > 0;
const planCard = (
  row: QuestionReview,
  question: { technologyId: string; keyPoints: string[] },
): PlanCard => ({
  questionId: row.questionId,
  technologyId: question.technologyId,
  stability: row.stability,
  difficulty: row.difficulty,
  introduced: dateDay(row.introducedOn),
  last: dateDay(row.lastOn),
  due: dateDay(row.dueOn),
  lastGrade: row.lastGrade,
  missed: row.lastMissed.filter((point) => question.keyPoints.includes(point)),
});
const savedPlan = (row: StudyPlan): Plan => ({
  start: dateDay(row.startedOn),
  target: dateDay(row.targetDate),
  minutesPerDay: row.minutesPerDay,
  minutesPerQuestion: row.minutesPerQuestion,
  questions: row.questions,
});
const planStatus = (row: StudyPlan, day: Day) =>
  day >= dateDay(row.targetDate) ? 'finished' : row.paused ? 'paused' : 'active';
/** The period keeps its first day while the plan runs, so a change does not move the phases. */
function changedPlan(input: PlanInput, row: StudyPlan | null, day: Day): Plan {
  const target = parseDay(input.targetDate);
  if (target <= day) throw new BadRequestException('Choose a date after today.');
  if (target > day + maxPlanDays) throw new BadRequestException('Choose a date within two years.');
  return {
    start: row && planStatus(row, day) !== 'finished' ? dateDay(row.startedOn) : day,
    target,
    minutesPerDay: input.minutesPerDay,
    minutesPerQuestion: input.minutesPerQuestion,
    questions: input.questions,
  };
}

@Injectable()
export class PlanService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(StudyService) private readonly study: StudyService,
  ) {}
  /** Everything about the plan that does not change while one question is answered. */
  async plan(ownerId: string, now = new Date()) {
    const row = await this.db.studyPlan.findUnique({ where: { ownerId } });
    const day = today(now, row?.timezone ?? 'UTC');
    const { cards, unseen, drafts, answered } = await this.progress(ownerId, day);
    const available = cards.length + unseen.length;
    if (!row) return { available, drafts, learned: cards.length, plan: null };
    const plan = savedPlan(row);
    const status = planStatus(row, day);
    const weak = cards.filter(isWeak).sort((a, b) => a.stability - b.stability);
    const { reviews, fresh, postponed } = workFor(plan, cards, day, {
      answered,
      available: unseen.length,
    });
    return {
      available,
      drafts,
      learned: cards.length,
      plan: {
        version: row.version,
        targetDate: dayText(plan.target),
        minutesPerDay: plan.minutesPerDay,
        minutesPerQuestion: plan.minutesPerQuestion,
        questions: plan.questions,
        timezone: row.timezone,
        status,
        missing: Math.max(0, plan.questions - available),
        schedule:
          status === 'finished' ? null : describe(plan, cards, day, answered, await loadReview()),
        work:
          status === 'active'
            ? { answered, reviews: reviews.length, fresh, postponed }
            : { answered, reviews: 0, fresh: 0, postponed: { reviews: 0, fresh: 0 } },
        weak: {
          total: weak.length,
          topics: weakTopics(weak),
          questions: await this.weakQuestions(ownerId, weak.slice(0, shownWeak)),
        },
      },
    };
  }
  /** What a plan with these values would look like. Saves nothing. */
  async preview(ownerId: string, body: unknown, now = new Date()) {
    const input = parse(planInput, body);
    const row = await this.db.studyPlan.findUnique({ where: { ownerId } });
    const day = today(now, input.timezone);
    const plan = changedPlan(input, row, day);
    const { cards, answered } = await this.progress(ownerId, day);
    return describe(plan, cards, day, answered, await loadReview());
  }
  async save(ownerId: string, body: unknown, now = new Date()) {
    const { version, ...input } = parse(planChange, body);
    const day = today(now, input.timezone);
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      if (!(await tx.studyTopic.count({ where: { ownerId } })))
        throw new BadRequestException('Choose topics before you make a plan.');
      const row = await tx.studyPlan.findUnique({ where: { ownerId } });
      if ((row?.version ?? 0) !== version) throw changedElsewhere();
      const plan = changedPlan(input, row, day);
      const data = {
        startedOn: dayDate(plan.start),
        targetDate: dayDate(plan.target),
        minutesPerDay: plan.minutesPerDay,
        minutesPerQuestion: plan.minutesPerQuestion,
        questions: plan.questions,
        timezone: input.timezone,
      };
      await tx.studyPlan.upsert({
        where: { ownerId },
        create: { ownerId, ...data },
        update: {
          ...data,
          version: { increment: 1 },
          // A pause belongs to the period that ended.
          ...(row && planStatus(row, day) === 'finished' ? { paused: false } : {}),
        },
      });
    });
    return this.plan(ownerId, now);
  }
  async pause(ownerId: string, body: unknown, now = new Date()) {
    const { version, paused } = parse(pauseInput, body);
    const changed = await this.db.studyPlan.updateMany({
      where: { ownerId, version },
      data: { paused, version: { increment: 1 } },
    });
    if (!changed.count) throw changedElsewhere();
    return this.plan(ownerId, now);
  }
  /** The next question of today and what is left after it. */
  async session(ownerId: string, now = new Date()) {
    const row = await this.db.studyPlan.findUnique({ where: { ownerId } });
    if (!row) return { status: 'none' as const, next: null };
    const day = today(now, row.timezone);
    const status = planStatus(row, day);
    if (status !== 'active') return { status, next: null };
    const { cards, unseen, answered } = await this.progress(ownerId, day);
    const { reviews, fresh, postponed } = workFor(savedPlan(row), cards, day, {
      answered,
      available: unseen.length,
    });
    const id = reviews[0]?.questionId ?? (fresh ? unseen[0].id : null);
    return {
      status,
      answered,
      left: reviews.length + fresh,
      postponed,
      next: id && (await this.studyQuestion(ownerId, id)),
    };
  }
  /** Records one repetition once: a second request for it changes nothing. */
  async answer(ownerId: string, body: unknown, now = new Date()) {
    const input = parse(answerInput, body);
    const { questionId, version, repetition, answer, grade } = input;
    const review = await loadReview();
    const recorded = await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const plan = await tx.studyPlan.findUnique({ where: { ownerId } });
      if (!plan) throw new NotFoundException('Make a study plan first.');
      const question = await tx.question.findFirst({
        where: { id: questionId, ownerId, state: 'approved' },
        include: { variants: { orderBy: { position: 'asc' } }, review: true },
      });
      if (!question) throw new NotFoundException('Question not found.');
      const before = question.review;
      if ((before?.repetitions ?? 0) !== repetition) return false;
      if (question.version !== version)
        throw new ConflictException('This question changed in another window. Reload the page.');
      const day = today(now, plan.timezone);
      const elapsed = before ? Math.max(0, day - dateDay(before.lastOn)) : 0;
      const { interval, ...memory } = review(before, elapsed, grade);
      const wording = nextWording(
        question.variants.map((variant) => variant.text),
        before?.lastWording ?? null,
      );
      const { gradedBy, missed } = await checkResult(tx, ownerId, input);
      const data = {
        ...memory,
        lastOn: dayDate(day),
        dueOn: dayDate(day + interval),
        repetitions: repetition + 1,
        lastGrade: grade,
        lastWording: wording,
        lastMissed: missed,
      };
      await tx.questionReview.upsert({
        where: { questionId },
        create: { questionId, ownerId, introducedOn: dayDate(day), ...data },
        update: data,
      });
      await tx.answerAttempt.create({
        data: {
          ownerId,
          questionId,
          repetition,
          wording,
          answer: answer || null,
          grade,
          gradedBy,
          missed,
          answeredOn: dayDate(day),
          answeredAt: now,
        },
      });
      await tx.answerDraft.deleteMany({ where: { questionId } });
      return true;
    });
    return {
      recorded,
      nextDate: await this.nextDate(ownerId, questionId),
      session: await this.session(ownerId, now),
    };
  }

  /** Answered questions that still belong to the chosen topics, in the order they were learned. */
  private async cards(ownerId: string, inPlan: Prisma.QuestionWhereInput) {
    const rows = await this.db.questionReview.findMany({
      where: { ownerId, question: inPlan },
      include: { question: { select: { technologyId: true, keyPoints: true } } },
      orderBy: [{ introducedOn: 'asc' }, { questionId: 'asc' }],
    });
    return rows.map((row) => planCard(row, row.question));
  }
  private async progress(ownerId: string, day: Day) {
    const choice = await this.study.choice(ownerId);
    const inPlan = planQuestions(ownerId, choice);
    const [cards, unseen, drafts, answered] = await Promise.all([
      this.cards(ownerId, inPlan),
      this.db.question.findMany({
        where: { ...inPlan, review: null },
        select: { id: true, technologyId: true },
        orderBy: [{ technology: { position: 'asc' } }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.db.question.count({ where: { ownerId, state: 'draft', ...chosenQuestions(choice) } }),
      this.db.answerAttempt.count({ where: { ownerId, answeredOn: dayDate(day) } }),
    ]);
    return { cards, unseen: takeTurns(unseen, cards), drafts, answered };
  }
  private async studyQuestion(ownerId: string, id: string) {
    const row = await this.db.question.findFirst({
      where: { id, ownerId },
      include: { variants: { orderBy: { position: 'asc' } }, review: true, draft: true },
    });
    const repetition = row?.review?.repetitions ?? 0;
    return (
      row && {
        id: row.id,
        version: row.version,
        technologyId: row.technologyId,
        level: row.level,
        language: row.language,
        repetition,
        wording: nextWording(
          row.variants.map((variant) => variant.text),
          row.review?.lastWording ?? null,
        ),
        keyPoints: row.keyPoints,
        sourceUrl: row.sourceUrl,
        /** What the owner wrote before leaving the page. */
        answer: row.draft?.repetition === repetition ? row.draft.answer : '',
      }
    );
  }
  /** Null when the question does not return before the target date. */
  private async nextDate(ownerId: string, questionId: string) {
    const row = await this.db.studyPlan.findUnique({ where: { ownerId } });
    if (!row) return null;
    const cards = await this.cards(
      ownerId,
      planQuestions(ownerId, await this.study.choice(ownerId)),
    );
    const index = cards.findIndex((card) => card.questionId === questionId);
    if (index < 0) return null;
    const due = dueDay(savedPlan(row), cards[index], index);
    return due < dateDay(row.targetDate) ? dayText(due) : null;
  }
  private async weakQuestions(ownerId: string, cards: PlanCard[]) {
    const rows = await this.db.question.findMany({
      where: { ownerId, id: { in: cards.map((card) => card.questionId) } },
      include: { variants: { orderBy: { position: 'asc' }, take: 1 } },
    });
    return cards.flatMap((card) => {
      const row = rows.find((item) => item.id === card.questionId);
      return row
        ? [
            {
              id: row.id,
              technologyId: row.technologyId,
              language: row.language,
              wording: row.variants[0].text,
              grade: card.lastGrade,
              missed: card.missed,
            },
          ]
        : [];
    });
  }
}
/** Weak questions and missed key points of each topic, the weakest topic first. */
function weakTopics(cards: readonly PlanCard[]) {
  const topics = new Map<string, { technologyId: string; questions: number; missed: number }>();
  for (const { technologyId, missed } of cards) {
    const topic = topics.get(technologyId) ?? { technologyId, questions: 0, missed: 0 };
    topic.questions++;
    topic.missed += missed.length;
    topics.set(technologyId, topic);
  }
  return [...topics.values()].sort((a, b) => b.questions - a.questions || b.missed - a.missed);
}
const changedElsewhere = () =>
  new ConflictException('The plan changed in another window. Reload the page.');
