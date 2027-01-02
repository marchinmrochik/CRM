import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../apps/api/src/database';
import { FeedService, feedCheck, maxNewADay } from '../apps/api/src/feed/feed.service';
import type { FeedReader } from '../apps/api/src/feed/feed.source';
import { sampleFeed } from '../apps/api/src/feed/feed.sample';
import { OperationsService } from '../apps/api/src/operations.service';
import { CatalogService } from '../apps/api/src/preparation/catalog.service';
import { StudyService } from '../apps/api/src/preparation/study.service';
import { ResumeService } from '../apps/api/src/resume.service';
import { SettingsService } from '../apps/api/src/settings.service';
import { addApplication } from './synthetic';

const db = new Database();
const settings = new SettingsService(db);
const operations = new OperationsService(db, new ResumeService(db));
const feed = new FeedService(db, settings, operations, new StudyService(db));
const owner = `integration-${randomUUID()}`;
const where = { ownerId: owner };
const signal = new AbortController().signal;
const day = 86400000;
const rss = (...titles: string[]): FeedReader => {
  const date = new Date().toUTCString();
  return async () =>
    `<rss>${titles
      .map(
        (title) =>
          `<item><title>${title}</title><link>https://jobs.dou.ua/companies/a/vacancies/${encodeURIComponent(title)}/?utm_source=x</link><description>React</description><pubDate>${date}</pubDate></item>`,
      )
      .join('')}</rss>`;
};
const turnOn = async (value = {}) => {
  await db.setting.deleteMany({ where });
  await settings.update(owner, 'application.feed', {
    version: 0,
    value: { enabled: true, ...value },
  });
};
/** One whole check, the way the worker does it. */
async function check(reader: FeedReader = sampleFeed, now = new Date()) {
  const { id } = await feed.check(owner);
  const run = await operations.get(owner, id);
  const { attempt } = (await operations.claim(id, run.generation, 'worker'))!;
  await feed.run(run, attempt.id, signal, reader, now);
  const { output, status } = await operations.get(owner, id);
  expect(status).toBe('succeeded');
  return output;
}
const titles = async () => (await feed.get(owner)).items.map((item) => item.title).sort();

beforeAll(async () => {
  await db.$connect();
  await new CatalogService(db).fill(owner);
});
afterEach(async () => {
  await db.feedItem.deleteMany({ where });
  await db.application.deleteMany({ where });
  await db.vacancy.deleteMany({ where });
  await db.company.deleteMany({ where });
  await db.operationRun.deleteMany({ where });
  await db.setting.deleteMany({ where });
});
afterAll(async () => {
  await db.technology.deleteMany({ where });
  await db.direction.deleteMany({ where });
  await db.$disconnect();
});
describe('feed of vacancies', () => {
  it('does nothing until the owner turns it on', async () => {
    await feed.schedule(owner);
    expect(await operations.latest(owner, feedCheck, null)).toBeNull();
    await expect(feed.check(owner)).rejects.toThrow('Turn the feed on first.');
    expect(await feed.count(owner)).toEqual({ count: 0 });
  });
  it('checks every six hours and joins a check that already works', async () => {
    await turnOn();
    await feed.schedule(owner);
    const first = (await operations.latest(owner, feedCheck, null))!;
    await feed.schedule(owner, new Date(Date.now() + 5 * 3600000));
    expect((await feed.check(owner)).id).toBe(first.id);
    await operations.cancel(owner, first.id);
    await feed.schedule(owner, new Date(Date.now() + 5 * 3600000));
    expect((await operations.latest(owner, feedCheck, null))!.id).toBe(first.id);
    await feed.schedule(owner, new Date(Date.now() + 7 * 3600000));
    expect((await operations.latest(owner, feedCheck, null))!.id).not.toBe(first.id);
  });
  it('adds what fits, explains the rest and never offers the same twice', async () => {
    await turnOn({ remoteOnly: true, stopText: 'casino', categories: ['Front End', 'Node.js'] });
    await addApplication(db, owner, {
      company: 'paper kite, inc.',
      title: 'Senior Frontend  engineer',
    });
    expect(await check()).toEqual({
      read: 8,
      added: 1,
      known: 3,
      postponed: 0,
      hidden: { format: 2, stop: 2 },
    });
    const { items, check: last } = await feed.get(owner);
    expect(items).toHaveLength(1);
    expect(items[0].topics.length).toBeGreaterThan(2);
    expect(items[0]).not.toHaveProperty('ownerId');
    expect(last).toMatchObject({ status: 'succeeded', error: null, result: { added: 1 } });
    expect(await check()).toMatchObject({ added: 0, known: 4 });
    expect(await feed.count(owner)).toEqual({ count: 1 });
    expect((await feed.get('another-owner')).items).toEqual([]);
  });
  it('saves a taken vacancy as an application and nothing more', async () => {
    await turnOn({ levels: ['senior'], stopTitle: 'paper kite' });
    await check();
    const [item] = (await feed.get(owner)).items;
    await expect(feed.take('another-owner', item.id)).rejects.toThrow('no longer in the feed');
    const { id, duplicate } = await feed.take(owner, item.id);
    expect(duplicate).toBe(false);
    const saved = await db.application.findUniqueOrThrow({
      where: { id: id! },
      include: { vacancy: { include: { company: true } } },
    });
    expect(saved).toMatchObject({
      status: 'draft',
      submittedAt: null,
      workMode: 'remote',
      channel: 'job_site',
      vacancy: {
        source: 'DOU',
        eligibility: 'unknown',
        title: 'Senior Full Stack Developer',
        company: { name: 'Blue Harbor Labs' },
      },
    });
    expect(saved.vacancy.description).toMatch(/^\$4500–5500\n\nWe build/);
    await expect(feed.take(owner, item.id)).rejects.toThrow('decided');
    await expect(feed.pass(owner, item.id, { reason: 'level' })).rejects.toThrow('decided');
    expect((await feed.get(owner)).items).toEqual([]);
  });
  it('does not save a vacancy that was added by hand meanwhile', async () => {
    await turnOn({ levels: ['senior'], stopTitle: 'paper kite' });
    await check();
    const [item] = (await feed.get(owner)).items;
    await addApplication(db, owner, { company: item.company, title: item.title });
    expect(await feed.take(owner, item.id)).toEqual({ duplicate: true, id: null });
    expect(await db.application.count({ where })).toBe(1);
  });
  it('passes by with a reason, and back', async () => {
    await turnOn();
    await check();
    const before = await titles();
    const [item] = (await feed.get(owner)).items;
    await expect(feed.pass(owner, item.id, { reason: 'mood' })).rejects.toThrow();
    await feed.pass(owner, item.id, { reason: 'level' });
    const { passed, summary } = await feed.get(owner);
    expect(passed).toMatchObject([{ id: item.id, reason: 'level' }]);
    expect(summary).toMatchObject({
      shown: 4,
      taken: 0,
      passed: [{ reason: 'level', count: 1 }],
      worthless: false,
    });
    // It stays passed although the site still shows it.
    expect(await check()).toMatchObject({ added: 0 });
    await feed.giveBack(owner, item.id);
    expect(await titles()).toEqual(before);
    await expect(feed.giveBack(owner, item.id)).rejects.toThrow('decided');
  });
  it('shows at most twenty new vacancies a day and the rest later', async () => {
    await turnOn();
    const many = rss(...Array.from({ length: 23 }, (_, index) => `Role ${index} в Company`));
    expect(await check(many)).toMatchObject({ added: maxNewADay, postponed: 3 });
    expect(await check(many)).toMatchObject({ added: 0, postponed: 3 });
    expect(await check(many, new Date(Date.now() + 2 * day))).toMatchObject({ added: 3 });
  });
  it('hides what waited for two weeks and forgets what the site no longer shows', async () => {
    await turnOn();
    await check(rss('Old role в Company'));
    await db.feedItem.updateMany({ where, data: { createdAt: new Date(Date.now() - 15 * day) } });
    expect((await feed.get(owner)).items).toEqual([]);
    await check(rss('Other role в Company'), new Date(Date.now() + 61 * day));
    expect(await titles()).toEqual(['Other role']);
  });
  it('says when the feed is not worth its time', async () => {
    await turnOn();
    await check();
    expect((await feed.get(owner)).summary.worthless).toBe(false);
    await db.operationRun.updateMany({
      where,
      data: { createdAt: new Date(Date.now() - 15 * day) },
    });
    expect((await feed.get(owner)).summary.worthless).toBe(true);
  });
  it('adds nothing when the site answers with something else or the feed is off', async () => {
    await turnOn();
    await expect(check(async () => '<html></html>')).rejects.toMatchObject({ code: 'FEED_FORMAT' });
    const { id } = await feed.check(owner);
    const { attempt } = (await operations.get(owner, id)) as unknown as { attempt: { id: string } };
    await db.setting.deleteMany({ where });
    await expect(
      feed.run({ id, ownerId: owner }, attempt?.id ?? '', signal, sampleFeed),
    ).rejects.toMatchObject({ code: 'FEED_OFF' });
    expect(await db.feedItem.count({ where })).toBe(0);
  });
});
