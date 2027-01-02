import { z } from 'zod';
import { OperationError } from '../operation-error';

/** Categories of jobs.dou.ua that match the directions of this app. The names are theirs. */
export const categories = [
  '.NET',
  'AI/ML',
  'Analyst',
  'Android',
  'Architect',
  'Big Data',
  'Blockchain',
  'C++',
  'Data Engineer',
  'Data Science',
  'DBA',
  'Design',
  'DevOps',
  'Embedded',
  'Engineering Manager',
  'Flutter',
  'Front End',
  'Golang',
  'Java',
  'Node.js',
  'PHP',
  'Product Manager',
  'Project Manager',
  'Python',
  'QA',
  'React Native',
  'Ruby',
  'Rust',
  'Salesforce',
  'Scala',
  'Security',
  'Support',
  'SysAdmin',
  'Unity',
  'iOS/macOS',
] as const;
export const feedLevels = ['junior', 'middle', 'senior', 'lead'] as const;
export const passReasons = [
  'stack',
  'level',
  'format',
  'salary',
  'company',
  'duties',
  'other',
] as const;
const list = z.string().trim().max(500).default('');
export const feedSettings = z
  .object({
    enabled: z.boolean().default(false),
    categories: z
      .array(z.enum(categories))
      .min(1)
      .max(3)
      .refine((values) => new Set(values).size === values.length)
      .default(['Front End']),
    remoteOnly: z.boolean().default(false),
    /** Empty means any. A title without a level always passes. */
    levels: z.array(z.enum(feedLevels)).max(4).default([]),
    /** Words separated by commas. An asterisk at the end stands for any ending. */
    words: list,
    stopTitle: list,
    stopText: list,
  })
  .strict();
export type FeedSettings = z.infer<typeof feedSettings>;
export interface FeedRecord {
  title: string;
  company: string;
  location: string;
  salary: string;
  url: string;
  text: string;
  publishedAt: Date | null;
}
export type HiddenReason = 'format' | 'level' | 'words' | 'stop';

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  laquo: '«',
  raquo: '»',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  middot: '·',
};
const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (whole, dec, hex, name) => {
    if (name) return entities[name.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 31 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
      ? String.fromCodePoint(code)
      : ' ';
  });
/** The value of a tag: text inside CDATA is taken as it is, other text is escaped. */
function field(item: string, tag: string) {
  const raw = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(item)?.[1] ?? '';
  const data = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(raw);
  return data ? data[1] : decode(raw);
}
const line = (text: string) => text.replace(/\s+/g, ' ').trim();
export const plainText = (html: string) =>
  decode(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<br\b[^>]*>|<\/(?:p|div|ul|ol|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const remote = /віддалено|удал[её]нно|remote/i;
const money = /^(?:(?:від|до|от)\s*)?(?:[$€₴]\s?\d|\d[\d\s]*(?:[$€₴]|грн|USD|EUR))/i;
/** "Role в Company, $3000–4000, City, віддалено" is everything that the title tells apart. */
export function splitTitle(value: string) {
  const text = line(decode(value));
  const middle = text.includes(' в ') ? ' в ' : ' at ';
  const at = text.lastIndexOf(middle);
  if (at < 1) return null;
  const parts = text.slice(at + middle.length).split(', ');
  const paid = parts.findIndex((part) => money.test(part));
  // Without a salary in between, "Inc." and "1st office" still belong to the name of the company,
  // and a place is a word with a capital letter.
  const place = (part: string) =>
    remote.test(part) ||
    /^за кордоном/i.test(part) ||
    (/^\p{Lu}[^.\d]*$/u.test(part) && !/^(?:LLC|Inc|Ltd|Corp|GmbH|JSC|ТОВ|ФОП)$/i.test(part));
  const named = paid > 0 ? paid : 1 + parts.slice(1).findIndex(place) || parts.length;
  const company = parts.slice(0, named).join(', ').trim();
  if (!company) return null;
  return {
    title: text.slice(0, at).trim().slice(0, 200),
    company: company.slice(0, 200),
    salary: paid > 0 ? parts[paid].slice(0, 100) : '',
    location: parts
      .slice(paid > 0 ? paid + 1 : named)
      .join(', ')
      .slice(0, 200),
  };
}
const host = 'jobs.dou.ua';
function link(value: string) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.host !== host || url.username) return null;
  for (const name of [...url.searchParams.keys()])
    if (name.startsWith('utm_')) url.searchParams.delete(name);
  return url.href.length <= 2048 ? url.href : null;
}
export const feedAddress = (category: string) =>
  `https://${host}/vacancies/feeds/?${new URLSearchParams({ category })}`;
/** Reads the RSS of the site. A record that cannot be understood is left out. */
export function parseFeed(xml: string): FeedRecord[] {
  if (!/<rss\b/i.test(xml.slice(0, 2000))) throw changedFormat();
  const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(([, item]) => item);
  const records = items.flatMap((item) => {
    const title = splitTitle(field(item, 'title'));
    const url = link(line(field(item, 'link')));
    const text = plainText(field(item, 'description')).slice(0, 59000);
    const date = new Date(line(field(item, 'pubDate')));
    if (!title?.title || !url || !text) return [];
    return [{ ...title, url, text, publishedAt: Number.isNaN(date.getTime()) ? null : date }];
  });
  if (items.length && !records.length) throw changedFormat();
  return records;
}
const changedFormat = () =>
  new OperationError(
    'FEED_FORMAT',
    'The site answered in an unknown form. Nothing was added. Use the bookmark or quick add.',
  );

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** Finds whole words: "Java" is not a part of "JavaScript", and "C" is not "C#". */
export function namesWord(text: string, words: string) {
  const terms = words
    .split(/[,;\n]/)
    .map((word) => line(word))
    .filter(Boolean)
    .map((word) =>
      word.endsWith('*') && word.length > 2
        ? `${escaped(word.slice(0, -1))}[\\p{L}\\p{N}]*`
        : escaped(word),
    );
  return (
    !!terms.length &&
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${terms.join('|')})(?![\\p{L}\\p{N}#+])`, 'iu').test(text)
  );
}
const levelWords: Record<(typeof feedLevels)[number], RegExp> = {
  junior:
    /(?<!\p{L})(?:junior|trainee|intern|джуніор|стаж[еёі]р|молодш\p{L}+|младш\p{L}+)(?!\p{L})/iu,
  middle: /(?<!\p{L})(?:middle|mid|мідл|мидл)(?!\p{L})/iu,
  senior: /(?<!\p{L})(?:senior|sr|старш\p{L}+|сеньйор|сеньор)(?!\p{L})/iu,
  lead: /(?<!\p{L})(?:lead|principal|staff|head|architect|лід|тімлід|тимлид)(?!\p{L})/iu,
};
/** Why the rules of the owner leave a vacancy out, or null when it stays. */
export function hiddenBy(record: FeedRecord, rules: FeedSettings): HiddenReason | null {
  if (rules.remoteOnly && !remote.test(record.location)) return 'format';
  const levels = feedLevels.filter((level) => levelWords[level].test(record.title));
  if (rules.levels.length && levels.length && !levels.some((level) => rules.levels.includes(level)))
    return 'level';
  if (
    namesWord(`${record.title}\n${record.company}`, rules.stopTitle) ||
    namesWord(record.text, rules.stopText)
  )
    return 'stop';
  if (/[^,;\s]/.test(rules.words) && !namesWord(record.title, rules.words)) return 'words';
  return null;
}
export const isRemote = (location: string) => remote.test(location);
