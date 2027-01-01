import { z } from 'zod';
import { withoutContacts } from '../ai/redaction';
import type { ProfileContent } from '../resume.domain';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => !value.includes('\0'));
const lines = z.array(text(500).refine(Boolean)).max(20);
export const briefInput = z.strictObject({
  version: z.number().int().nonnegative(),
  link: z
    .union([z.url({ protocol: /^https?$/ }).max(2048), z.literal('')])
    .transform((value) => value || null),
  requirements: lines,
  exampleIds: z.array(z.uuid()).max(30),
  questions: lines,
  notes: text(10000),
});

const heading =
  /^(?:.{0,30}(?:requirements|required|must[- ]have|qualifications|skills|what (?:we|you).{0,25}|you (?:have|will need|are)|требовани|ожида|обязательно|что (?:нужно|важно)|нам важно|вимоги|очіку|обовʼязков|обов'язков|що (?:потрібно|важливо)|нам важливо).{0,40})$/iu;
const bullet = /^[•*·–—\-▪●✓✔]\s*|^\d{1,2}[.)]\s+/u;
const suggested = 10;
/** Pay, place and employment: what the company gives, not what it asks for. */
const conditions = new RegExp(
  [
    String.raw`[$€£₴₽]|(?<=\d)\s?[kк](?!\p{L})|\b(?:usd|eur|gbp|pln|uah|rub|kzt|byn|chf|cad)\b|(?:руб|грн|долл|евро|євро|тыс|тис)\p{L}*`,
    String.raw`\b(?:salary|compensation|rate|budget|gross|net|from|up to|to)\b`,
    String.raw`(?:зарплат|оплат|ставк|вилк|доход|дохід)\p{L}*`,
    String.raw`(?:per|an?|/|в|за|на)\s*(?:month|year|hour|day|annum|месяц|год|час|день|місяць|рік|годину)(?!\p{L})`,
    String.raw`на руки|до вычета|(?<!\p{L})(?:от|до|від|по|мес|міс|и|или|або|та)(?!\p{L})|\b(?:or|and|with|possible)\b`,
    String.raw`\b(?:fully |100% )?(?:remote(?:ly)?|hybrid|on-?site|office)\b|(?:полностью |повністю )?(?:удал[её]нн?|віддален|дистанционн|гибрид|гібрид|офис|офіс)\p{L}*`,
    String.raw`\b(?:full|part)[- ]?time\b|\b(?:b2b|contract|permanent)\b|(?:полн|повн|частичн|частков)\p{L}* (?:занятост|зайнятіст|рабоч|день|ставк)\p{L}*(?: день)?`,
    String.raw`(?<!\p{L})(?:работа|робота|формат|занятость|контракт)(?!\p{L})|\b(?:work|format|type)\b`,
  ].join('|'),
  'giu',
);
const isCondition = (line: string) => {
  const rest = line.replace(conditions, ' ');
  return rest !== line && !/\p{L}/u.test(rest);
};
/**
 * The lines that a vacancy lists as requirements. Only a start for the owner: nothing is found in
 * a text without a list, and then the owner writes the requirements.
 */
export function mainRequirements(description: string, limit = suggested) {
  const found: string[] = [];
  const all: string[] = [];
  let inside = false;
  for (const raw of description.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const item = line.replace(bullet, '').trim();
    if (isCondition(item)) continue;
    const listed = item !== line;
    if (
      !listed &&
      line.length <= 80 &&
      (heading.test(line.replace(/[:：]$/, '')) || /[:：]$/.test(line))
    ) {
      inside = heading.test(line.replace(/[:：]$/, ''));
      continue;
    }
    if (listed) all.push(item);
    // A sentence without a bullet belongs to the list only right after its heading.
    if (inside && (listed || line.length <= 200)) found.push(item);
  }
  const chosen = found.length ? found : all;
  return [...new Set(chosen.map((item) => item.slice(0, 500)))].slice(0, limit);
}

export interface Example {
  id: string;
  title: string;
  text: string;
}
/** Work, projects and achievements that the owner confirmed. Contacts are left out. */
export function approvedExamples(profile: ProfileContent | null): Example[] {
  const examples = (profile?.facts ?? [])
    .filter((fact) => fact.approved && ['experience', 'project', 'achievement'].includes(fact.kind))
    .flatMap((fact) => {
      const title = [fact.title, fact.job?.company].filter(Boolean).join(' · ');
      return fact.job
        ? fact.job.bullets.map(({ id, text }) => ({ id, title, text }))
        : [{ id: fact.id, title, text: fact.text }];
    });
  return withoutContacts(profile ?? {}, examples);
}
const common = new Set(
  `and the for with you your our are will have has from that this into able work working experience
  years year strong good knowledge understanding ability skills team etc или для как что это при над
  опыт работы работа лет года знание знания умение хорошее уверенное або для як що це при над досвід
  роботи робота років знання вміння добре впевнене`.split(/\s+/),
);
const words = (value: string) =>
  new Set(
    (value.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.]*[\p{L}\p{N}]?[+#]*/gu) ?? [])
      .map((word) => word.replace(/\.$/, ''))
      .filter((word) => (word.length > 2 || /[+#]$|^\p{Lu}/u.test(word)) && !common.has(word)),
  );
const shownExamples = 5;
/** The examples that share most words with the requirements. Words only, with no judgement. */
export function matchingExamples(examples: readonly Example[], requirements: readonly string[]) {
  const wanted = words(requirements.join('\n'));
  return examples
    .map((example, index) => ({
      id: example.id,
      index,
      shared: [...words(`${example.title}\n${example.text}`)].filter((word) => wanted.has(word))
        .length,
    }))
    .filter((item) => item.shared)
    .sort((a, b) => b.shared - a.shared || a.index - b.index)
    .slice(0, shownExamples)
    .map((item) => item.id);
}
