import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { englishReview } from '../ai/tasks/english-review';
import { interviewReport } from '../ai/tasks/interview-report';
import { interviewTurn, type InterviewTurn } from '../ai/tasks/interview-turn';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { MockInterview, MockTurn, OperationRun, Prisma } from '../generated/prisma/client';
import { OperationError } from '../operation-error';
import { OperationsService } from '../operations.service';
import type { AiRunDetails } from '../ai/runner';
import {
  answerSeconds,
  isOver,
  mayFollowUp,
  mockAnswer,
  mockInput,
  mockNext,
  mockQuestions,
  openTopics,
  topicsSchema,
  type MockTopic,
} from './mock.domain';
import { SettingsService } from '../settings.service';
import { explanation } from '../english/english.domain';
import { lockPreparation } from './owner-lock';
import { dateDay, dayDate, today } from './plan.domain';
import { insertQuestions } from './questions.service';
import { withoutRepeats } from './similar-questions';
import { chosenQuestions, StudyService } from './study.service';

type Transaction = Prisma.TransactionClient;
type Mock = MockInterview & { turns: MockTurn[] };
const turnTask = interviewTurn.id as 'interview.turn';
const reportTask = interviewReport.id as 'interview.report';
const englishTask = englishReview.id as 'english.review';
const include = { turns: { orderBy: { position: 'asc' as const } } };
const topicsOf = (mock: MockInterview) => topicsSchema.parse(mock.topics);
const isWaiting = ({ turns }: Mock) => !turns.length || turns.at(-1)!.answer !== null;

/** A mock interview: questions one by one, without grades until it ends. */
@Injectable()
export class MockService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(AiService) private readonly ai: AiService,
    @Inject(StudyService) private readonly study: StudyService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}
  async list(ownerId: string) {
    const rows = await this.db.mockInterview.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { _count: { select: { turns: { where: { answer: { not: null } } } } } },
    });
    return rows.map(({ id, title, mode, state, level, language, createdAt, _count }) => ({
      id,
      title,
      mode,
      state,
      level,
      language,
      createdAt,
      answered: _count.turns,
    }));
  }
  async get(ownerId: string, id: string) {
    return view(await this.find(this.db, ownerId, id));
  }
  async start(ownerId: string, body: unknown) {
    const input = parse(mockInput, body);
    if (input.mode === 'ai') await this.ai.assertReady(ownerId, turnTask);
    const vacancy = input.vacancyId
      ? await this.db.vacancy.findFirst({
          where: { id: input.vacancyId, ownerId },
          include: { company: { select: { name: true } } },
        })
      : null;
    if (input.vacancyId && !vacancy) throw new NotFoundException('Vacancy not found.');
    const name = { en: 'nameEn', ru: 'nameRu', uk: 'nameUk' } as const;
    const technologies = await this.db.technology.findMany({
      where: { ownerId, id: { in: input.technologyIds } },
    });
    const topics: MockTopic[] = input.technologyIds.flatMap((technologyId) => {
      const found = technologies.find((item) => item.id === technologyId);
      return found ? [{ technologyId, name: found[name[input.language]] }] : [];
    });
    if (topics.length !== input.technologyIds.length)
      throw new BadRequestException('A chosen technology is no longer available.');
    if (!topics.length) {
      if (!vacancy || input.mode === 'bank')
        throw new BadRequestException('Choose at least one topic.');
      topics.push({ technologyId: null, name: vacancy.title });
    }
    const id = await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const mock = await tx.mockInterview.create({
        data: {
          ownerId,
          mode: input.mode,
          level: input.level,
          language: input.language,
          title: vacancy
            ? `${vacancy.title} · ${vacancy.company.name}`
            : topics.map((topic) => topic.name).join(', '),
          vacancyId: vacancy?.id,
          description: vacancy?.description ?? '',
          topics,
          questionLimit: input.questions,
          minutes: input.minutes,
          reviewEnglish: input.reviewEnglish && input.language === 'en',
        },
        include,
      });
      await this.ask(tx, mock);
      return mock.id;
    });
    return this.get(ownerId, id);
  }
  /** The answer is written before anything else happens. The same answer sent twice counts once. */
  async answer(ownerId: string, id: string, body: unknown, now = new Date()) {
    const { position, answer } = parse(mockAnswer, body);
    await this.change(ownerId, id, async (tx, mock) => {
      const turn = mock.turns.find((item) => item.position === position);
      if (turn?.answer === answer) return;
      if (!turn || turn.answer !== null || mock.state === 'finished') throw changedElsewhere();
      await tx.mockTurn.update({
        where: { interviewId_position: { interviewId: id, position } },
        data: { answer, answeredAt: now },
      });
      const spent = answerSeconds(turn.askedAt, mock.resumedAt, now);
      const saved = await tx.mockInterview.update({
        where: { id },
        data: { spentSeconds: { increment: spent }, state: 'active' },
        include,
      });
      await this.ask(tx, saved, now);
    });
    return this.get(ownerId, id);
  }
  /** Asks again after a cancelled or failed request, if wanted without AI from now on. */
  async next(ownerId: string, id: string, body: unknown) {
    const { mode } = parse(mockNext, body);
    if (mode === 'ai') await this.ai.assertReady(ownerId, turnTask);
    await this.change(ownerId, id, async (tx, mock) => {
      if (mock.state === 'finished' || !isWaiting(mock)) throw changedElsewhere();
      await this.withdraw(tx, ownerId, id);
      const data = { mode, state: 'active' as const };
      await this.ask(tx, await tx.mockInterview.update({ where: { id }, data, include }));
    });
    return this.get(ownerId, id);
  }
  async pause(ownerId: string, id: string, now = new Date()) {
    await this.change(ownerId, id, async (tx, mock) => {
      if (mock.state !== 'active') throw changedElsewhere();
      const turn = mock.turns.at(-1);
      const spent =
        turn && turn.answer === null ? answerSeconds(turn.askedAt, mock.resumedAt, now) : 0;
      await tx.mockInterview.update({
        where: { id },
        data: { state: 'paused', spentSeconds: { increment: spent } },
      });
    });
    return this.get(ownerId, id);
  }
  async resume(ownerId: string, id: string, now = new Date()) {
    await this.change(ownerId, id, async (tx, mock) => {
      if (mock.state !== 'paused') throw changedElsewhere();
      await tx.mockInterview.update({
        where: { id },
        data: { state: 'active', resumedAt: now },
      });
    });
    return this.get(ownerId, id);
  }
  async finish(ownerId: string, id: string) {
    await this.change(ownerId, id, async (tx, mock) => {
      if (mock.state === 'finished') return;
      await this.withdraw(tx, ownerId, id);
      await this.end(tx, id);
    });
    return this.get(ownerId, id);
  }
  async remove(ownerId: string, id: string) {
    await this.change(ownerId, id, async (tx) => {
      await this.withdraw(tx, ownerId, id);
      await tx.mockInterview.delete({ where: { id } });
    });
    return { ok: true };
  }
  /** One report per interview. After a failure the same button starts it again. */
  async report(ownerId: string, id: string) {
    const mock = await this.find(this.db, ownerId, id);
    if (mock.state !== 'finished') throw changedElsewhere();
    const turns = mock.turns.filter((turn) => turn.answer !== null);
    if (!turns.length) throw new BadRequestException('Answer at least one question first.');
    return this.ai.start(
      ownerId,
      reportTask,
      {
        title: mock.title,
        level: mock.level,
        language: mock.language,
        turns: turns.map(({ position, topic, question, keyPoints, answer }) => ({
          position,
          topic,
          question,
          keyPoints,
          answer,
        })),
      },
      { targetId: id, key: id },
    );
  }
  /** Only the language of the answers. It never sees the grades and changes nothing in the report. */
  async reviewEnglish(ownerId: string, id: string, body: unknown) {
    const { explainIn } = parse(explanation, body);
    const mock = await this.find(this.db, ownerId, id);
    if (mock.state !== 'finished' || !mock.reviewEnglish) throw changedElsewhere();
    const answers = mock.turns.filter((turn) => turn.answer);
    if (!answers.length) throw new BadRequestException('Answer at least one question first.');
    const { value } = await this.settings.get(ownerId, 'application.english');
    return this.ai.start(
      ownerId,
      englishTask,
      {
        level: value.level,
        explainIn,
        answers: answers.map(({ position, question, answer }) => ({
          number: position,
          question,
          text: answer,
        })),
      },
      { targetId: id, key: `${id}-${explainIn}` },
    );
  }
  /** Puts chosen questions into the question bank, or brings the known ones back tomorrow. */
  async addToStudy(ownerId: string, id: string, body: unknown, now = new Date()) {
    const { positions } = parse(mockQuestions, body);
    const result = { added: 0, again: 0, similar: 0, outside: 0 };
    await this.change(ownerId, id, async (tx, mock) => {
      const plan = await tx.studyPlan.findUnique({ where: { ownerId } });
      const tomorrow = dayDate(today(now, plan?.timezone ?? 'UTC') + 1);
      const chosen = chosenQuestions(await this.study.choice(ownerId));
      const fits = (technologyId: string) =>
        (!chosen.language || chosen.language === mock.language) &&
        chosen.OR.some(
          (topic) => topic.technologyId === technologyId && topic.level === mock.level,
        );
      for (const turn of mock.turns.filter((item) => positions.includes(item.position))) {
        const { technologyId } = turn;
        const known = turn.questionId
          ? await tx.question.findFirst({
              where: { id: turn.questionId, ownerId },
              include: { review: true },
            })
          : null;
        if (known) {
          if (known.review && dateDay(known.review.dueOn) > dateDay(tomorrow))
            await tx.questionReview.update({
              where: { questionId: known.id },
              data: { dueOn: tomorrow },
            });
          result.again++;
          if (!fits(known.technologyId)) result.outside++;
          continue;
        }
        if (!technologyId || !(await tx.technology.count({ where: { ownerId, id: technologyId } })))
          throw new BadRequestException('This question has no study topic. Add it by hand.');
        const saved = await tx.questionVariant.findMany({
          where: { question: { ownerId, technologyId, language: mock.language } },
          select: { text: true },
        });
        const question = { wordings: [turn.question] };
        if (
          withoutRepeats(
            [question],
            saved.map((wording) => wording.text),
            [turn.topic],
          ).repeated
        ) {
          result.similar++;
          continue;
        }
        const questionId = randomUUID();
        await insertQuestions(tx, ownerId, 'ai', [
          {
            id: questionId,
            technologyId,
            level: mock.level,
            language: mock.language,
            state: 'approved',
            wordings: question.wordings,
            keyPoints: turn.keyPoints,
            sourceUrl: null,
          },
        ]);
        await tx.mockTurn.update({
          where: { interviewId_position: { interviewId: id, position: turn.position } },
          data: { questionId },
        });
        result.added++;
        if (!fits(technologyId)) result.outside++;
      }
    });
    return result;
  }

  /** For the worker: no request is spent on a question that nobody waits for. */
  async assertCurrent(run: OperationRun) {
    if (!(await this.waitingFor(this.db, run))) throw obsolete();
  }
  /** For the worker: ends the run and adds its question in one transaction. */
  async addTurn(
    run: OperationRun,
    attemptId: string,
    output: InterviewTurn,
    details: AiRunDetails,
  ) {
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, run.ownerId);
      const ended = await this.operations.finish(
        run.id,
        attemptId,
        output,
        details as unknown as Prisma.InputJsonValue,
        tx,
      );
      const mock = ended && (await this.waitingFor(tx, run));
      if (!mock) return;
      const topic = topicsOf(mock).find((item) => item.name === output.topic);
      await this.write(tx, mock, { ...output, technologyId: topic?.technologyId ?? null });
    });
  }
  private async waitingFor(db: Transaction, run: OperationRun) {
    const { position } = interviewTurn.input.parse(run.input);
    const mock = await db.mockInterview.findFirst({
      where: { id: run.targetId ?? '', ownerId: run.ownerId, state: { not: 'finished' } },
      include,
    });
    return mock && isWaiting(mock) && mock.turns.length === position - 1 ? mock : null;
  }
  /** Asks for the next question, or ends the interview when a limit is reached. */
  private async ask(tx: Transaction, mock: Mock, now = new Date()) {
    if (isOver(mock, mock.turns.length)) return this.end(tx, mock.id, now);
    const topics = openTopics(topicsOf(mock), mock.turns);
    if (mock.mode === 'bank') return this.askFromBank(tx, mock, topics, now);
    const input: z.infer<typeof interviewTurn.input> = {
      position: mock.turns.length + 1,
      questionLimit: mock.questionLimit,
      title: mock.title,
      description: mock.description,
      level: mock.level,
      language: mock.language,
      topics: topics.map((topic) => topic.name),
      mayFollowUp: mayFollowUp(mock.turns),
      turns: mock.turns.map(({ topic, followUp, question, answer }) => ({
        topic,
        followUp,
        question,
        answer: answer ?? '',
      })),
    };
    const id = randomUUID();
    await tx.operationRun.create({
      data: {
        id,
        ownerId: mock.ownerId,
        kind: turnTask,
        targetId: mock.id,
        requestKey: `${turnTask}:${id}`,
        input,
        nextRequestedBy: mock.ownerId,
      },
    });
  }
  private async askFromBank(tx: Transaction, mock: Mock, topics: readonly MockTopic[], now: Date) {
    const asked = mock.turns.flatMap((turn) => turn.questionId ?? []);
    const find = (among: readonly MockTopic[]) =>
      tx.question.findMany({
        where: {
          ownerId: mock.ownerId,
          state: 'approved',
          level: mock.level,
          language: mock.language,
          technologyId: { in: among.flatMap((topic) => topic.technologyId ?? []) },
          id: { notIn: asked },
        },
        include: { variants: { orderBy: { position: 'asc' } }, review: true },
      });
    const all = topicsOf(mock);
    const fresh = await find(topics);
    const questions = fresh.length ? fresh : await find(all);
    if (!questions.length) {
      if (!mock.turns.length)
        throw new BadRequestException(
          'There are no approved questions for these topics, this level and language.',
        );
      return this.end(tx, mock.id, now);
    }
    // The weakest questions come first: forgotten ones, then new ones, then well-known ones.
    const strength = (question: (typeof questions)[number]) =>
      question.review
        ? question.review.lastGrade === 'forgot'
          ? -1
          : question.review.stability
        : 0;
    const least = Math.min(...questions.map(strength));
    const weakest = questions.filter((question) => strength(question) === least);
    const question = weakest[Math.floor(Math.random() * weakest.length)];
    const variant = question.variants[Math.floor(Math.random() * question.variants.length)];
    await this.write(
      tx,
      mock,
      {
        followUp: false,
        topic: all.find((topic) => topic.technologyId === question.technologyId)!.name,
        technologyId: question.technologyId,
        question: variant.text,
        keyPoints: question.keyPoints,
        questionId: question.id,
      },
      now,
    );
  }
  private async write(
    tx: Transaction,
    mock: Mock,
    turn: InterviewTurn & { technologyId: string | null; questionId?: string },
    now = new Date(),
  ) {
    await tx.mockTurn.create({
      data: { ...turn, interviewId: mock.id, position: mock.turns.length + 1, askedAt: now },
    });
  }
  private async end(tx: Transaction, id: string, now = new Date()) {
    // A question without an answer was never discussed.
    await tx.mockTurn.deleteMany({ where: { interviewId: id, answer: null } });
    await tx.mockInterview.update({ where: { id }, data: { state: 'finished', finishedAt: now } });
  }
  /** Stops a request for the next question that is still on its way. */
  private async withdraw(tx: Transaction, ownerId: string, id: string) {
    const runs = await tx.operationRun.findMany({
      where: {
        ownerId,
        kind: turnTask,
        targetId: id,
        status: { in: ['queued', 'running', 'retrying'] },
      },
      select: { id: true },
    });
    for (const run of runs) await this.operations.cancel(ownerId, run.id, tx);
  }
  private async change(
    ownerId: string,
    id: string,
    work: (tx: Transaction, mock: Mock) => Promise<void>,
  ) {
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      await work(tx, await this.find(tx, ownerId, id));
    });
  }
  private async find(db: Transaction, ownerId: string, id: string) {
    const mock = await db.mockInterview.findFirst({ where: { id, ownerId }, include });
    if (!mock) throw new NotFoundException('Mock interview not found.');
    return mock;
  }
}
/** Key points stay hidden until the interview ends. */
function view(mock: Mock) {
  const finished = mock.state === 'finished';
  return {
    id: mock.id,
    mode: mock.mode,
    state: mock.state,
    level: mock.level,
    language: mock.language,
    title: mock.title,
    vacancyId: mock.vacancyId,
    topics: topicsOf(mock).map((topic) => topic.name),
    questionLimit: mock.questionLimit,
    minutes: mock.minutes,
    reviewEnglish: mock.reviewEnglish,
    spentSeconds: mock.spentSeconds,
    createdAt: mock.createdAt,
    finishedAt: mock.finishedAt,
    waiting: !finished && isWaiting(mock),
    turns: mock.turns.map((turn) => ({
      position: turn.position,
      followUp: turn.followUp,
      topic: turn.topic,
      question: turn.question,
      answer: turn.answer,
      keyPoints: finished ? turn.keyPoints : [],
      canStudy: finished && !!(turn.questionId ?? turn.technologyId),
    })),
  };
}
const changedElsewhere = () =>
  new ConflictException('The interview changed in another window. Reload the page.');
const obsolete = () =>
  new OperationError('STALE_INPUT', 'The interview no longer waits for this question.');
