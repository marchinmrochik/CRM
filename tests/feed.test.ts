import { describe, expect, it, vi } from 'vitest';
import {
  categories,
  feedAddress,
  feedSettings,
  hiddenBy,
  namesWord,
  parseFeed,
  passReasons,
  plainText,
  splitTitle,
  type FeedRecord,
} from '../apps/api/src/feed/feed.domain';
import { sampleFeed } from '../apps/api/src/feed/feed.sample';
import { readFeed } from '../apps/api/src/feed/feed.source';
import {
  categories as webCategories,
  feedLevels as webLevels,
  hiddenReasons,
  passReasons as webReasons,
} from '../apps/web/features/applications/feed/feed';
import { feedLevels } from '../apps/api/src/feed/feed.domain';

const signal = new AbortController().signal;
const rules = (value = {}) => feedSettings.parse({ enabled: true, ...value });

describe('titles of the feed', () => {
  it.each([
    [
      'Front-End Developer в Перший окремий батальйон, від&nbsp;$2000, Харків',
      ['Front-End Developer', 'Перший окремий батальйон', 'від $2000', 'Харків'],
    ],
    [
      'Lead Frontend &amp; WordPress Developer в Northwind, віддалено',
      ['Lead Frontend & WordPress Developer', 'Northwind', '', 'віддалено'],
    ],
    ['Frontend Developer в Сокіл, 1 загін, $600–2800', ['Сокіл, 1 загін', '$600–2800', '']],
    ['QA Engineer в Сокіл, 1 загін, Київ, Львів', ['Сокіл, 1 загін', '', 'Київ, Львів']],
    [
      'QA в Paper Kite, Inc., LLC, Київ, віддалено',
      ['Paper Kite, Inc., LLC', '', 'Київ, віддалено'],
    ],
    ['Інженер в команду даних в Northwind', ['Інженер в команду даних', 'Northwind', '', '']],
    ['Java Developer at Northwind, remote', ['Java Developer', 'Northwind', '', 'remote']],
  ])('reads %s', (title, expected) => {
    const parts = splitTitle(title)!;
    const all = [parts.title, parts.company, parts.salary, parts.location];
    expect(all.slice(-expected.length)).toEqual(expected);
  });
  it('leaves out a title without a company', () => {
    expect(splitTitle('Developer')).toBeNull();
    expect(splitTitle(' в ')).toBeNull();
  });
});
describe('reading the feed', () => {
  it('reads records, drops marks of the sender and turns HTML into text', async () => {
    const records = parseFeed(await sampleFeed('Front End', signal));
    expect(records).toHaveLength(4);
    expect(records[0]).toMatchObject({
      title: 'Senior Full Stack Developer',
      company: 'Blue Harbor Labs',
      salary: '$4500–5500',
      location: 'віддалено',
      url: 'https://jobs.dou.ua/companies/example/vacancies/900001/',
    });
    expect(records[0].text).toBe(
      'We build planning tools for small shipping companies.\n\n• TypeScript, React and Node.js every day\n\n• PostgreSQL, Docker\n\n• English for calls with the team',
    );
  });
  it('refuses a page that is not a feed and skips only broken records', () => {
    const item = (title: string, link: string, text = '<![CDATA[<p>Text</p>]]>') =>
      `<item><title>${title}</title><link>${link}</link><description>${text}</description></item>`;
    const good = 'https://jobs.dou.ua/companies/a/vacancies/1/';
    const feed = (...items: string[]) => `<rss version="2.0">${items.join('')}</rss>`;
    expect(() => parseFeed('<html>Check your browser</html>')).toThrow('unknown form');
    expect(() => parseFeed(feed(item('QA в A', 'https://example.com/1')))).toThrow('unknown form');
    expect(parseFeed(feed())).toEqual([]);
    const records = parseFeed(
      feed(
        item('QA в A', good),
        item('QA в A', 'https://jobs.dou.ua.example.com/1'),
        item('QA в A', 'javascript:alert(1)'),
        item('No company', good),
        item('QA в A', good, ''),
      ),
    );
    expect(records).toEqual([
      {
        title: 'QA',
        company: 'A',
        salary: '',
        location: '',
        url: good,
        text: 'Text',
        publishedAt: null,
      },
    ]);
  });
  it('keeps the text and removes what could run', () => {
    expect(
      plainText('<p>A &amp; B&#39;s</p><script>alert(1)</script><br/>&lt;b&gt; &unknown;'),
    ).toBe("A & B's\n\n<b> &unknown;");
  });
});
describe('rules of the owner', () => {
  const record: FeedRecord = {
    title: 'Senior Full Stack Developer (React/Node.js)',
    company: 'Lucky Seven',
    location: 'Київ, віддалено',
    salary: '',
    url: 'https://jobs.dou.ua/companies/a/vacancies/1/',
    text: 'Платформа для гемблінгу. JavaScript, C#.',
    publishedAt: null,
  };
  it.each([
    [{}, null],
    [{ remoteOnly: true }, null],
    [{ levels: ['middle'] }, 'level'],
    [{ levels: ['senior', 'lead'] }, null],
    [{ words: 'angular, full stack' }, null],
    [{ words: 'angular; vue' }, 'words'],
    [{ words: ' , ' }, null],
    [{ stopTitle: 'lucky seven' }, 'stop'],
    [{ stopText: 'гемблінг' }, null],
    [{ stopText: 'гемблінг*' }, 'stop'],
    [{ stopText: 'java, C' }, null],
    [{ stopText: 'c#' }, 'stop'],
  ])('%j gives %s', (value, expected) => {
    expect(hiddenBy(record, rules(value))).toBe(expected);
  });
  it('shows a title without a level and hides work that is not remote', () => {
    const plain = { ...record, title: 'React Developer', location: 'Київ' };
    expect(hiddenBy(plain, rules({ levels: ['senior'] }))).toBeNull();
    expect(hiddenBy(plain, rules({ remoteOnly: true }))).toBe('format');
    expect(hiddenBy({ ...record, title: 'Стажер QA' }, rules({ levels: ['senior'] }))).toBe(
      'level',
    );
  });
  it('treats signs of the owner as text', () => {
    expect(namesWord('Anything', '.*')).toBe(false);
    expect(namesWord('Developer (.NET)', '.net')).toBe(true);
  });
  it('accepts one to three different categories', () => {
    expect(feedSettings.parse({})).toMatchObject({ enabled: false, categories: ['Front End'] });
    for (const value of [[], ['Java', 'Java'], ['Unknown'], ['Java', 'QA', 'PHP', 'DBA']])
      expect(feedSettings.safeParse({ categories: value }).success).toBe(false);
  });
});
describe('the request to the site', () => {
  const answer = (body: string, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(body, { status }));
  it('asks only the fixed address and follows no redirects', async () => {
    const request = answer('<rss/>');
    expect(await readFeed(request)('Node.js', signal)).toBe('<rss/>');
    expect(feedAddress('iOS/macOS')).toBe(
      'https://jobs.dou.ua/vacancies/feeds/?category=iOS%2FmacOS',
    );
    expect(request).toHaveBeenCalledWith(
      feedAddress('Node.js'),
      expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
    );
  });
  it.each([
    [answer('', 503), { code: 'FEED_NETWORK', automatic: true }],
    [answer('', 429), { code: 'FEED_NETWORK' }],
    [answer('', 403), { code: 'FEED_REFUSED', retryable: true, automatic: false }],
    [answer('x'.repeat(5 * 1024 * 1024 + 1)), { code: 'FEED_SIZE', retryable: false }],
    [vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')), { code: 'FEED_NETWORK' }],
  ])('tells why there is no answer (%#)', async (request, expected) => {
    await expect(readFeed(request)('QA', signal)).rejects.toMatchObject(expected);
  });
});
it('offers in the browser exactly what the server accepts', () => {
  expect(webCategories).toEqual([...categories]);
  expect(Object.keys(webLevels)).toEqual([...feedLevels]);
  expect(Object.keys(webReasons)).toEqual([...passReasons]);
  expect(Object.keys(hiddenReasons)).toEqual(['format', 'level', 'words', 'stop']);
});
