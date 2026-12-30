import { z } from 'zod';

export const levels = ['junior', 'middle', 'senior'] as const;
export const languages = ['en', 'ru', 'uk'] as const;
export const states = ['draft', 'approved'] as const;
export const maxWordings = 3;
export const maxKeyPoints = 12;

// PostgreSQL cannot store the zero character.
const plain = (value: string) => !value.includes('\0');
const text = (max: number) => z.string().trim().min(1).max(max).refine(plain);
/** The editor shows one key point per line, so a key point has no line breaks. */
const line = (max: number) =>
  z
    .string()
    .overwrite((value) => value.replace(/\s+/g, ' ').trim())
    .min(1)
    .max(max)
    .refine(plain);
/** Two texts that differ only in letter case or spaces are the same question. */
export const normalized = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

/** The fields that a saved question and a record of an imported file have in common. */
export const questionFields = {
  level: z.enum(levels),
  language: z.enum(languages),
  state: z.enum(states).default('draft'),
  wordings: z
    .array(text(1000))
    .min(1)
    .max(maxWordings)
    .refine((items) => new Set(items.map(normalized)).size === items.length),
  keyPoints: z.array(line(500)).min(1).max(maxKeyPoints),
  sourceUrl: z
    .union([
      z
        .url({ protocol: /^https?$/ })
        .max(2000)
        .refine(plain),
      z.literal(''),
    ])
    .nullish()
    .transform((value) => value || null),
};
export const questionInput = z.strictObject({ technologyId: z.uuid(), ...questionFields });
export type QuestionInput = z.infer<typeof questionInput>;

const filterFields = {
  q: z.string().trim().max(200).refine(plain).default(''),
  technologyId: z.union([z.uuid(), z.literal('')]).default(''),
  level: z.enum([...levels, '']).default(''),
  language: z.enum([...languages, '']).default(''),
  state: z.enum([...states, '']).default(''),
};
export const questionFilter = z.strictObject(filterFields);
export type QuestionFilter = z.infer<typeof questionFilter>;
export const questionList = z.strictObject({
  ...filterFields,
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export const bulkInput = z.strictObject({
  action: z.enum(['approve', 'delete']),
  target: z.union([
    z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) }),
    /** Everything that matches the filter. `total` is the number the owner saw and confirmed. */
    z.strictObject({ filter: questionFilter, total: z.number().int().positive() }),
  ]),
});

const name = z.string().trim().max(100).refine(plain).default('');
/** One name is enough: it is used in the languages that were left empty. */
export const namesInput = z
  .strictObject({ en: name, ru: name, uk: name })
  .refine((names) => names.en || names.ru || names.uk, { path: ['name'] })
  .transform(({ en, ru, uk }) => ({
    nameEn: en || ru || uk,
    nameRu: ru || en || uk,
    nameUk: uk || en || ru,
  }));
export type NameColumns = z.infer<typeof namesInput>;
const version = z.number().int().positive();
export const directionInput = z.strictObject({ names: namesInput });
export const directionChange = z.strictObject({
  version,
  names: namesInput.optional(),
  hidden: z.boolean().optional(),
});
const placement = {
  shared: z.boolean(),
  directionIds: z
    .array(z.uuid())
    .max(50)
    .transform((ids) => [...new Set(ids)]),
};
const placed = (value: { shared: boolean; directionIds: string[] }) =>
  value.shared !== value.directionIds.length > 0;
export const technologyInput = z
  .strictObject({ names: namesInput, ...placement })
  .refine(placed, { path: ['directionIds'] });
export const technologyChange = z.strictObject({
  version,
  names: namesInput.optional(),
  hidden: z.boolean().optional(),
  placement: z
    .strictObject(placement)
    .refine(placed, { path: ['directionIds'] })
    .optional(),
});
export const orderInput = z.strictObject({
  ids: z
    .array(z.uuid())
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const studyInput = z.strictObject({
  /** 0 until the choice is saved for the first time. */
  version: z.number().int().nonnegative(),
  language: z.enum(languages),
  topics: z
    .array(z.strictObject({ technologyId: z.uuid(), level: z.enum(levels) }))
    .max(200)
    .refine((topics) => new Set(topics.map((t) => t.technologyId)).size === topics.length),
});

/** A readable key for an entry that the owner adds. It never changes, even after renaming. */
export function catalogKey(name: string, taken: ReadonlySet<string>) {
  const base =
    name
      .toLowerCase()
      .replaceAll('+', 'plus')
      .replaceAll('#', 'sharp')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'topic';
  let key = base;
  for (let number = 2; taken.has(key); number++) key = `${base}-${number}`;
  return key;
}
