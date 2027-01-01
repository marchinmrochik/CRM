import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { AiService } from '../ai/ai.service';
import { englishReview } from '../ai/tasks/english-review';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { EnglishCard, Prisma } from '../generated/prisma/client';
import { lockPreparation } from '../preparation/owner-lock';
import { dateDay, dayDate, dayText, today } from '../preparation/plan.domain';
import { loadReview } from '../preparation/repetition';
import { profileSchema } from '../resume.domain';
import { SettingsService } from '../settings.service';
import { builtInScenarios, wordScenarios } from './english.data';
import {
  cardInput,
  checkInput,
  fitsLevel,
  gradeInput,
  listInput,
  mistakesInput,
  personalScenarios,
  type CardKind,
  type Scenario,
} from './english.domain';

const task = englishReview.id as 'english.review';
const maxCards = 500;
/** Checks that decide whether a kind of mistake is repeated. */
const recentChecks = 100;
type Reader = Pick<Prisma.TransactionClient, 'englishCard' | 'candidateProfile'>;

/** English practice: the same repetition as for questions, but without a plan and a date. */
@Injectable()
export class EnglishService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AiService) private readonly ai: AiService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}
  async list(ownerId: string, query: unknown, now = new Date()) {
    const { timezone } = parse(listInput, query);
    const day = today(now, timezone);
    const [{ value }, scenarios, rows, directions] = await Promise.all([
      this.settings.get(ownerId, 'application.english'),
      this.scenarios(this.db, ownerId),
      this.db.englishCard.findMany({ where: { ownerId } }),
      this.db.direction.findMany({
        where: { ownerId, technologies: { some: { technology: { studyTopics: { some: {} } } } } },
        select: { key: true },
      }),
    ]);
    const studied = new Set(directions.map(({ key }) => key));
    const saved = new Map(rows.map((row) => [row.key, row]));
    const cards = scenarios
      // A card that was already practised stays, whatever level and topics are chosen now.
      .filter(
        (item) =>
          (fitsLevel(item, value.level) && (!item.topic || studied.has(item.topic))) ||
          saved.get(item.key)?.repetitions,
      )
      .map(({ key, kind, prompt, points, topic, translation }) => {
        const row = saved.get(key);
        const due = row?.dueOn ? dateDay(row.dueOn) : null;
        return {
          key,
          kind,
          prompt,
          points,
          topic,
          translation,
          repetition: row?.repetitions ?? 0,
          answer: row?.draft ?? '',
          state:
            due === null ? ('new' as const) : due <= day ? ('due' as const) : ('later' as const),
          dueOn: due === null ? null : dayText(due),
          lastGrade: row?.lastGrade ?? null,
        };
      });
    return {
      level: value.level,
      cards,
      answeredToday: rows.filter((row) => row.lastOn && dateDay(row.lastOn) === day).length,
    };
  }
  async add(ownerId: string, body: unknown) {
    const card = parse(cardInput, body);
    await this.insert(ownerId, [{ key: `own.${randomUUID()}`, ...card }]);
    return { added: 1 };
  }
  async remove(ownerId: string, key: string) {
    if (!isStored(key)) throw new BadRequestException('Only your own cards can be deleted.');
    const { count } = await this.db.englishCard.deleteMany({ where: { ownerId, key } });
    if (!count) throw new NotFoundException('Card not found.');
    return { deleted: true };
  }
  /** The answer is saved first, so it stays whatever happens to the check. */
  async check(ownerId: string, body: unknown) {
    const { key, repetition, answer, explainIn } = parse(checkInput, body);
    const { prompt } = await this.change(ownerId, key, repetition, async (tx, card) => {
      await tx.englishCard.upsert({
        where: { ownerId_key: { ownerId, key } },
        create: { ownerId, key, draft: answer },
        update: { draft: answer },
      });
      return card;
    });
    const { value } = await this.settings.get(ownerId, 'application.english');
    const targetId = `${key}-${repetition}`;
    return this.ai.start(
      ownerId,
      task,
      { level: value.level, explainIn, answers: [{ number: 1, question: prompt, text: answer }] },
      {
        targetId,
        key: `${targetId}-${createHash('sha256').update(`${explainIn} ${answer}`).digest('hex')}`,
      },
    );
  }
  /** Records one repetition once: a second request for it is refused and changes nothing. */
  async grade(ownerId: string, body: unknown, now = new Date()) {
    const { key, repetition, grade, timezone } = parse(gradeInput, body);
    const day = today(now, timezone);
    const review = await loadReview();
    return this.change(ownerId, key, repetition, async (tx, _card, row) => {
      const before =
        row && row.stability !== null && row.difficulty !== null
          ? { stability: row.stability, difficulty: row.difficulty }
          : null;
      const elapsed = row?.lastOn ? Math.max(0, day - dateDay(row.lastOn)) : 0;
      const { interval, ...memory } = review(before, elapsed, grade);
      const data = {
        ...memory,
        draft: '',
        repetitions: repetition + 1,
        lastOn: dayDate(day),
        dueOn: dayDate(day + interval),
        lastGrade: grade,
      };
      await tx.englishCard.upsert({
        where: { ownerId_key: { ownerId, key } },
        create: { ownerId, key, ...data },
        update: data,
      });
      return { dueOn: dayText(day + interval) };
    });
  }
  /** In how many recent checks each kind of mistake came up. */
  async mistakeKinds(ownerId: string) {
    const runs = await this.db.operationRun.findMany({
      where: { ownerId, kind: task, status: 'succeeded' },
      orderBy: { createdAt: 'desc' },
      take: recentChecks,
      select: { output: true },
    });
    const counts: Record<string, number> = {};
    for (const { output } of runs) {
      const review = englishReview.output.safeParse(output);
      if (!review.success) continue;
      for (const kind of new Set(review.data.mistakes.map((item) => item.kind)))
        counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return counts;
  }
  /** Makes cards of the mistakes that the owner chose. The same mistake is one card. */
  async addMistakes(ownerId: string, body: unknown) {
    const { runId, chosen } = parse(mistakesInput, body);
    const run = await this.db.operationRun.findFirst({
      where: { id: runId, ownerId, kind: task, status: 'succeeded' },
    });
    const review = englishReview.output.safeParse(run?.output);
    if (!review.success) throw new NotFoundException('Card not found.');
    const cards = chosen.flatMap((place) => {
      const mistake = review.data.mistakes[place - 1];
      if (!mistake) return [];
      const { quote, correction, explanation } = mistake;
      const id = createHash('sha256').update(`${quote}\0${correction}`.toLowerCase()).digest('hex');
      return [
        {
          key: `mistake.${id.slice(0, 32)}`,
          prompt: `Say it correctly and use it in a new sentence: “${quote}”`,
          points: [correction, explanation],
        },
      ];
    });
    const added = await this.insert(ownerId, cards);
    return { added, known: cards.length - added };
  }

  private async insert(
    ownerId: string,
    cards: { key: string; prompt: string; points: string[] }[],
  ) {
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const own = await tx.englishCard.count({ where: { ownerId, prompt: { not: null } } });
      if (own + cards.length > maxCards)
        throw new BadRequestException(
          'There are already 500 own cards. Delete some of them first.',
        );
      const { count } = await tx.englishCard.createMany({
        data: cards.map((card) => ({ ownerId, ...card })),
        skipDuplicates: true,
      });
      return count;
    });
  }
  private async scenarios(db: Reader, ownerId: string): Promise<Scenario[]> {
    const [profile, stored] = await Promise.all([
      db.candidateProfile.findUnique({ where: { ownerId } }),
      db.englishCard.findMany({
        where: { ownerId, prompt: { not: null } },
        orderBy: [{ createdAt: 'desc' }, { key: 'asc' }],
      }),
    ]);
    return [
      ...personalScenarios(profileSchema.safeParse(profile?.content).data ?? null),
      ...builtInScenarios,
      ...wordScenarios,
      ...stored.map(({ key, prompt, points }) => ({
        key,
        kind: key.split('.')[0] as CardKind,
        level: null,
        prompt: prompt!,
        points,
      })),
    ];
  }
  private change<T>(
    ownerId: string,
    key: string,
    repetition: number,
    action: (tx: Prisma.TransactionClient, card: Scenario, row: EnglishCard | null) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const card = (await this.scenarios(tx, ownerId)).find((item) => item.key === key);
      if (!card) throw new NotFoundException('Card not found.');
      const row = await tx.englishCard.findUnique({ where: { ownerId_key: { ownerId, key } } });
      if ((row?.repetitions ?? 0) !== repetition)
        throw new ConflictException('This card changed in another window. Reload the page.');
      return action(tx, card, row);
    });
  }
}
const isStored = (key: string) => /^(own|mistake)\./.test(key);
