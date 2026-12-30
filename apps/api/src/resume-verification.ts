import type { ResumeContent } from './resume.domain';

type Kind = 'number' | 'date' | 'technology' | 'degree' | 'employer';
type Claim = { kind: Kind; value: string; key: string };
export type FactIssue = {
  factId: string | null;
  field: 'headline' | 'title' | 'context' | 'text';
  kind: Kind;
  value: string;
};

// Keep aliases explicit. Similar words such as Java and JavaScript are separate claims.
const terms = {
  technology: [
    'javascript|js',
    'typescript|ts',
    'react|reactjs|react.js',
    'node|nodejs|node.js',
    'nextjs|next.js',
    'vue|vuejs|vue.js',
    'postgres|postgresql',
    'kubernetes|k8s',
    'aws|amazon web services',
    'gcp|google cloud',
    'dotnet|.net',
    'golang|go',
    'angular',
    'svelte',
    'redux',
    'graphql',
    'php',
    'python',
    'ruby',
    'rust',
    'java',
    'kotlin',
    'swift',
    'scala',
    'spring',
    'django',
    'flask',
    'fastapi',
    'laravel',
    'c++',
    'c#',
    'html',
    'css',
    'sql',
    'mongodb',
    'mysql',
    'redis',
    'sqlite',
    'docker',
    'azure',
    'terraform',
    'linux',
    'git',
    'jenkins',
    'kafka',
    'elasticsearch',
    'ansible',
    'spark',
    'pandas',
    'tensorflow',
    'pytorch',
    'figma',
    'jira',
    'playwright',
    'selenium',
    'cypress',
  ],
  degree: [
    "bachelor|bachelors|bachelor’s|bachelor's|bsc|b.sc|бакалавр|бакалавра",
    "master|masters|master’s|master's|msc|m.sc|магистр|магистра|магістр|магістра",
    'phd|ph.d|doctorate|доктор философии|доктор філософії',
    'mba',
  ],
};
const dictionary = new Map<string, { kind: 'degree' | 'technology'; key: string }>();
for (const kind of ['technology', 'degree'] as const) {
  for (const group of terms[kind])
    for (const alias of group.split('|')) dictionary.set(alias, { kind, key: group });
}
const aliases = Array.from(dictionary.keys())
  .sort((a, b) => b.length - a.length)
  .map((s) => s.replace(/[.+]/g, '\\$&'));
const term = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${aliases.join('|')})(?![\p{L}\p{N}])`,
  'giu',
);
const months = [
  'jan|january|янв|январь|января|січ|січень|січня',
  'feb|february|фев|февраль|февраля|лют|лютий|лютого',
  'mar|march|мар|март|марта|бер|березень|березня',
  'apr|april|апр|апрель|апреля|кві|квітень|квітня',
  'may|май|мая|травень|травня',
  'jun|june|июн|июнь|июня|чер|червень|червня',
  'jul|july|июл|июль|июля|лип|липень|липня',
  'aug|august|авг|август|августа|сер|серпень|серпня',
  'sep|sept|september|сен|сентябрь|сентября|вер|вересень|вересня',
  'oct|october|окт|октябрь|октября|жов|жовтень|жовтня',
  'nov|november|ноя|ноябрь|ноября|лис|листопад|листопада',
  'dec|december|дек|декабрь|декабря|гру|грудень|грудня',
].map((m) => m.split('|'));
const namedMonth = new RegExp(
  String.raw`(?<!\p{L})(?:([0-3]?\d)\s+)?(${months.flat().join('|')})\.?\s+((?:19|20)\d\d)(?!\d)`,
  'giu',
);
const numericDate =
  /(?<!\d)(?:((?:19|20)\d\d)[./-](0?[1-9]|1[012])(?:[./-]([0-3]?\d))?|(?:([0-3]?\d)[./-])?(0?[1-9]|1[012])[./-]((?:19|20)\d\d))(?!\d)/gu;
const dateKey = (year: string, month: string | number, day?: string) =>
  [year, Number(month), Number(day || 0)].join('-');
const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
const company =
  /(?<!\p{L})(?:[Aa]t|[Ww]orked for|[Ee]mployer|[Cc]ompany|[Кк]омпании|[Кк]омпанії|[Рр]аботал[аи]? в|[Пп]рацюва(?:в|ла|ли) [ув]|[Рр]оботодавець|[Рр]аботодатель)\s*:?\s+["«“]?(\p{Lu}[\p{L}\d&.-]*(?: +\p{Lu}[\p{L}\d&.-]*){0,4})/gu;

// These names are also ordinary words, so only the capitalised form is a claim about a technology.
const ordinary = new Set(['go', 'node', 'spring', 'rust', 'ruby', 'swift', 'spark', 'flask']);
function claims(input: string, evidence = false): Claim[] {
  const text = input.normalize('NFKC');
  const found: Claim[] = [];
  function add(kind: Kind, value: string, key = normalize(value)) {
    found.push({ kind, value, key: kind + ':' + key });
    return ' ';
  }
  for (const [value] of text.matchAll(term)) {
    const item = dictionary.get(value.toLowerCase());
    if (item && (evidence || !ordinary.has(value))) add(item.kind, value, item.key);
  }
  for (const [, value] of text.matchAll(company)) {
    // In "At Acme I built" the pronoun is not a part of the name.
    add('employer', value.replace(/ I$/u, '').replace(/[.]+$/u, ''));
  }
  const rest = text
    .replace(/(?<![\p{L}\p{N}])k8s(?![\p{L}\p{N}])/giu, ' ')
    .replace(namedMonth, (value, day: string, month: string, year: string) =>
      add(
        'date',
        value,
        dateKey(year, months.findIndex((m) => m.includes(month.toLowerCase())) + 1, day),
      ),
    )
    .replace(
      numericDate,
      (value, y: string, m: string, d: string, day: string, month: string, year: string) =>
        add('date', value, dateKey(y || year, m || month, d || day)),
    )
    .replace(
      /(?<!\p{L})(?:present|по настоящее время|дотепер|до сьогодні|по теперішній час)(?!\p{L})/giu,
      (v) => add('date', v, 'current'),
    );
  for (const [value] of rest.matchAll(
    /(?:\d{1,3}(?:[ ,.'’]\d{3})+|\d+)(?:[.,]\d+)?(?:\s*%|\+)?/gu,
  )) {
    const key = value
      .replace(/[\s'’]/gu, '')
      .replace(/[.,](?=\d{3}(?:[.,]|$|[%+]))/gu, '')
      .replace(',', '.');
    add(/^(?:19|20)\d\d$/u.test(value) ? 'date' : 'number', value, key);
  }
  return found;
}

function mentions(source: string, value: string) {
  const name = normalize(value).replace(/[.*+?^${}()|[\]\\]/gu, (char) => '\\' + char);
  return new RegExp('(?<![\\p{L}\\p{N}])' + name + '(?![\\p{L}\\p{N}])', 'u').test(
    normalize(source),
  );
}
function unsupported(source: string, text: string) {
  const known = new Set(claims(source, true).map((c) => c.key));

  const seen = new Set<string>();
  return claims(text).filter((c) => {
    if (seen.has(c.key) || known.has(c.key)) return false;
    seen.add(c.key);
    if (c.kind === 'date' && /^\d{4}$/u.test(c.value))
      return !Array.from(known).some((k) => k.startsWith(c.key + '-'));
    if (c.kind === 'employer') return !mentions(source, c.value);
    return true;
  });
}

export function verifyFacts(approved: ResumeContent, draft: ResumeContent): FactIssue[] {
  const issues: FactIssue[] = [];
  const evidence = new Map(approved.blocks.map((b) => [b.factId, b]));
  const describe = (b: ResumeContent['blocks'][number]) => [b.title, b.context, b.text].join('\n');
  const check = (
    factId: string | null,
    field: FactIssue['field'],
    source: string,
    value: string,
  ) => {
    for (const claim of unsupported(source, value).slice(0, 10))
      issues.push({ factId, field, kind: claim.kind, value: claim.value });
  };
  if (draft.headline !== approved.headline)
    check(
      null,
      'headline',
      [approved.headline, ...approved.blocks.map(describe)].join('\n'),
      draft.headline,
    );
  for (const block of draft.blocks) {
    const fact = evidence.get(block.factId);
    if (!fact) continue; // evidenceProblem rejects unknown or unapproved references.
    for (const field of ['title', 'context', 'text'] as const) {
      if (block[field] === fact[field]) continue;
      check(block.factId, field, describe(fact), block[field]);
    }
    if (block.kind === 'experience' && block.context !== fact.context) {
      const employer = block.context.split(/[·|,;\n]| +[-–—] +| +(?=\d{4})/u)[0].trim();
      if (
        employer &&
        /\p{L}/u.test(employer) &&
        !mentions(fact.context, employer) &&
        !claims(employer).some((c) => c.kind === 'date' && c.value === employer)
      )
        issues.push({ factId: block.factId, field: 'context', kind: 'employer', value: employer });
    }
  }
  return issues;
}

/** `employer` is the company the letter is written to: naming it claims nothing about the past. */
export function letterIssues(approved: ResumeContent, text: string, employer = '') {
  const source = [
    employer,
    approved.headline,
    ...approved.blocks.flatMap((b) => [b.title, b.context, b.text]),
  ].join('\n');
  return unsupported(source, text)
    .slice(0, 10)
    .map(({ kind, value }) => ({ kind, value }));
}
