import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { testRun } from '../config';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { OperationRun, Prisma } from '../generated/prisma/client';
import { OperationError } from '../operation-error';
import { OperationsService } from '../operations.service';
import { demoOwner } from '../owner';
import { StudyService } from '../preparation/study.service';
import { quickInput, sameVacancy, saveQuickEntry, vacancyKey } from '../quick-entry';
import { SettingsService } from '../settings.service';
import { hiddenBy, isRemote, parseFeed, passReasons, type FeedRecord } from './feed.domain';
import { sampleFeed } from './feed.sample';
import { readFeed, type FeedReader } from './feed.source';

export const feedCheck = 'feed.check';
const hour = 3600000;
const day = 24 * hour;
const everyHours = 6;
export const maxNewADay = 20;
/** An advertisement that waited longer is usually filled. */
const shownDays = 14;
const keptDays = 60;
/** Fewer vacancies taken in two weeks do not pay for the time that the feed takes. */
const worthTaking = 3;
const working = ['queued', 'running', 'retrying'];
const passInput = z.object({ reason: z.enum(passReasons) }).strict();
export interface FeedResult {
  read: number;
  added: number;
  known: number;
  /** Left for the next check because of the daily limit. */
  postponed: number;
  hidden: Partial<Record<string, number>>;
}

@Injectable()
export class FeedService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(StudyService) private readonly study: StudyService,
  ) {}
  private waiting = (ownerId: string, now = new Date()) =>
    ({
      ownerId,
      state: 'new',
      createdAt: { gt: new Date(now.getTime() - shownDays * day) },
    }) satisfies Prisma.FeedItemWhereInput;
  async count(ownerId: string) {
    const { value } = await this.settings.get(ownerId, 'application.feed');
    return {
      count: value.enabled ? await this.db.feedItem.count({ where: this.waiting(ownerId) }) : 0,
    };
  }
  async get(ownerId: string, now = new Date()) {
    const since = new Date(now.getTime() - shownDays * day);
    const [rows, passed, run, summary] = await Promise.all([
      this.db.feedItem.findMany({
        where: this.waiting(ownerId, now),
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        take: 100,
        omit: { ownerId: true, key: true, seenAt: true },
      }),
      this.db.feedItem.findMany({
        where: { ownerId, state: 'passed', decidedAt: { gt: since } },
        orderBy: { decidedAt: 'desc' },
        take: 20,
        select: { id: true, title: true, company: true, url: true, reason: true },
      }),
      this.operations.latest(ownerId, feedCheck, null),
      this.summary(ownerId, now),
    ]);
    const topics = await this.study.topicsIn(
      ownerId,
      rows.map((row) => `${row.title}\n${row.text}`),
    );
    return {
      items: rows.map((row, index) => ({ ...row, topics: topics[index] })),
      passed,
      check: run && {
        status: run.status,
        at: run.completedAt ?? run.createdAt,
        error: run.status === 'failed' ? run.errorReason : null,
        result: run.status === 'succeeded' ? (run.output as unknown as FeedResult) : null,
      },
      summary,
    };
  }
  /** What the feed gave in two weeks, so that the owner can see if it is worth keeping. */
  private async summary(ownerId: string, now: Date) {
    const since = new Date(now.getTime() - shownDays * day);
    const [shown, taken, reasons, first] = await Promise.all([
      this.db.feedItem.count({ where: { ownerId, createdAt: { gt: since } } }),
      this.db.feedItem.count({ where: { ownerId, state: 'taken', decidedAt: { gt: since } } }),
      this.db.feedItem.groupBy({
        by: ['reason'],
        where: { ownerId, state: 'passed', decidedAt: { gt: since } },
        _count: { _all: true },
      }),
      this.db.operationRun.findFirst({
        where: { ownerId, kind: feedCheck, status: 'succeeded' },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
    ]);
    return {
      days: shownDays,
      shown,
      taken,
      passed: reasons
        .map(({ reason, _count }) => ({ reason: reason ?? 'other', count: _count._all }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
      worthless: !!first && first.createdAt < since && taken < worthTaking,
    };
  }
  /** Started by the owner. A check that already works is not repeated. */
  async check(ownerId: string) {
    const { value } = await this.settings.get(ownerId, 'application.feed');
    if (!value.enabled) throw new ConflictException('Turn the feed on first.');
    const latest = await this.operations.latest(ownerId, feedCheck, null);
    const run =
      latest && working.includes(latest.status)
        ? latest
        : await this.operations.create(ownerId, feedCheck, null, `feed-${randomUUID()}`, {});
    return { id: run.id, status: run.status };
  }
  async schedule(ownerId: string, now = new Date()) {
    const { value } = await this.settings.get(ownerId, 'application.feed');
    if (!value.enabled) return;
    const latest = await this.operations.latest(ownerId, feedCheck, null);
    const last = latest?.completedAt ?? latest?.createdAt;
    if (last && now.getTime() - last.getTime() < everyHours * hour) return;
    await this.check(ownerId);
  }
  /** The work of the background process. */
  async run(
    run: Pick<OperationRun, 'id' | 'ownerId'>,
    attemptId: string,
    signal: AbortSignal,
    reader: FeedReader = testRun || run.ownerId === demoOwner ? sampleFeed : readFeed(),
    now = new Date(),
  ) {
    const { ownerId } = run;
    const { value: rules } = await this.settings.get(ownerId, 'application.feed');
    if (!rules.enabled) throw new OperationError('FEED_OFF', 'The feed is turned off.');
    const read: FeedRecord[] = [];
    for (const category of rules.categories)
      read.push(...parseFeed(await reader(category, signal)));
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))`;
      const select = { title: true, url: true } as const;
      const [items, vacancies, today] = await Promise.all([
        tx.feedItem.findMany({
          where: { ownerId },
          select: { ...select, company: true, key: true },
        }),
        tx.vacancy.findMany({
          where: { ownerId },
          select: { ...select, company: { select: { name: true } } },
        }),
        tx.feedItem.count({
          where: { ownerId, createdAt: { gt: new Date(now.getTime() - day) } },
        }),
      ]);
      const known = [...items, ...vacancies.map((v) => ({ ...v, company: v.company.name }))];
      const result: FeedResult = {
        read: read.length,
        added: 0,
        known: 0,
        postponed: 0,
        hidden: {},
      };
      const added: FeedRecord[] = [];
      const newest = read.sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
      for (const record of newest) {
        if (known.some((saved) => sameVacancy(saved, record))) {
          result.known++;
          continue;
        }
        const reason = hiddenBy(record, rules);
        if (reason) result.hidden[reason] = (result.hidden[reason] ?? 0) + 1;
        else if (today + added.length >= maxNewADay) result.postponed++;
        else {
          added.push(record);
          known.push(record);
        }
      }
      result.added = added.length;
      await tx.feedItem.createMany({
        data: added.map((record) => ({ ...record, ownerId, key: vacancyKey(record.url) })),
      });
      // A decision is kept while the site shows the advertisement, so it does not come back.
      await tx.feedItem.updateMany({
        where: { ownerId, key: { in: read.map((record) => vacancyKey(record.url)) } },
        data: { seenAt: now },
      });
      await tx.feedItem.deleteMany({
        where: { ownerId, seenAt: { lt: new Date(now.getTime() - keptDays * day) } },
      });
      await this.operations.finish(
        run.id,
        attemptId,
        result as unknown as Prisma.InputJsonValue,
        undefined,
        tx,
      );
    });
  }
  /** Saves the vacancy as an application in preparation. Nothing is sent to the company. */
  async take(ownerId: string, id: string) {
    const item = await this.db.feedItem.findFirst({ where: { id, ownerId } });
    if (!item) throw new NotFoundException('This vacancy is no longer in the feed.');
    if (item.state === 'taken') throw decided();
    const saved = await saveQuickEntry(
      this.db,
      ownerId,
      quickInput.parse({
        title: item.title,
        company: item.company,
        url: item.url,
        description: [item.salary, item.text].filter(Boolean).join('\n\n'),
        location: item.location || 'Unknown',
        workMode: isRemote(item.location) ? 'remote' : 'unknown',
        channel: 'job_site',
      }),
    );
    await this.db.feedItem.update({
      where: { id },
      data: { state: 'taken', reason: null, decidedAt: new Date() },
    });
    return saved.duplicate ? { duplicate: true, id: null } : { duplicate: false, id: saved.id };
  }
  async pass(ownerId: string, id: string, body: unknown) {
    const { reason } = parse(passInput, body);
    return this.decide(ownerId, id, 'new', { state: 'passed', reason, decidedAt: new Date() });
  }
  async giveBack(ownerId: string, id: string) {
    return this.decide(ownerId, id, 'passed', { state: 'new', reason: null, decidedAt: null });
  }
  private async decide(
    ownerId: string,
    id: string,
    from: 'new' | 'passed',
    data: Prisma.FeedItemUpdateManyMutationInput,
  ) {
    const changed = await this.db.feedItem.updateMany({
      where: { id, ownerId, state: from },
      data,
    });
    if (!changed.count) throw decided();
    return { ok: true };
  }
}
const decided = () =>
  new ConflictException('This vacancy was decided in another window. Reload the page.');
