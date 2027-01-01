import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { renderResume } from '../apps/api/src/resume.pdf';
import { profileSchema, contentSchema } from '../apps/api/src/resume.domain';
import { checkResumePdf, verifyReadingOrder, vacancyTerms } from '../apps/api/src/resume-readback';

const profile = profileSchema.parse({
  name: 'Alex Morgan',
  email: 'alex@example.com',
  phone: '+1 202 555 0100',
  location: 'Kyiv',
  website: 'https://example.com',
  facts: [],
  headline: 'Developer',
});
const content = contentSchema.parse({
  headline: profile.headline,
  blocks: [
    {
      factId: randomUUID(),
      kind: 'experience',
      title: 'Engineer',
      context: 'Northstar · 2021-04 – Present',
      text: 'React, C++ and TypeScript.',
    },
  ],
});

it.each([
  ['Alex Morgan', 'Engineer', 'Developed React interfaces.'],
  ['Алексей Морозов', 'Инженер', 'Разрабатывал приложения на React.'],
  ['Олексій Морозов', 'Інженер', 'Розробляв застосунки на React.'],
])(
  'checks the finished bytes across multiple pages for %s',
  async (name, title, text) => {
    const candidate = { ...profile, name, headline: title };
    const resume = contentSchema.parse({
      headline: title,
      blocks: Array.from({ length: 5 }, (_, index) => ({
        ...content.blocks[0],
        factId: randomUUID(),
        kind: index === 4 ? 'education' : 'experience',
        title: title + ' ' + index,
        text: ('• ' + text + '\n').repeat(30),
      })),
    });
    const bytes = await renderResume(candidate, resume);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
    expect(bytes.toString('latin1')).toContain('/FontFile2');
    expect(
      await checkResumePdf(bytes, candidate, resume, 'React required. Kubernetes preferred.'),
    ).toEqual({ present: ['React'], missing: ['Kubernetes'] });
  },
  30000,
);
it('checks every field and rejects unreadable, missing and reordered text', async () => {
  const text =
    'Alex Morgan Developer alex@example.com | +1 202 555 0100 | Kyiv | https://example.com Experience Engineer Northstar · 2021-04 – Present React, C++ and TypeScript.';
  expect(() => verifyReadingOrder(text, profile, content)).not.toThrow();
  for (const [original, reason] of [
    ['Alex', 'name'],
    ['Kyiv', 'contact'],
    ['Experience', 'section'],
    ['2021', 'date'],
    ['React', 'wording'],
  ]) {
    expect(() => verifyReadingOrder(text.replace(original, '?'), profile, content)).toThrow(reason);
  }
  expect(() => verifyReadingOrder(text + 'extra', profile, content)).toThrow('wording');
  await expect(checkResumePdf(Buffer.from('invalid'), profile, content, '')).rejects.toThrow(
    'could not be read',
  );
  expect(
    vacancyTerms('C++ C# .NET JS Java React React', 'ReactJS, C# and JavaScript, .NET'),
  ).toEqual({ present: ['C#', '.NET'], missing: ['C++', 'JS', 'Java', 'React'] });
  const vacancy = 'Orchid Travel\nRequirements:\n- Strong React\n- Docker\nWe offer:\n- Vacation';
  expect(vacancyTerms(vacancy, 'React')).toEqual({ present: ['React'], missing: ['Docker'] });
});

import { vacancyChecks } from '../apps/web/lib/vacancy-checks';
it('shows explicit constraints and relevant vacancy excerpts before tailoring', () => {
  expect(
    vacancyChecks(
      'React required. English B2. Work permit required. Remote from Europe.',
      'Only EU residents',
    ),
  ).toEqual(['Only EU residents', 'English B2.', 'Work permit required.', 'Remote from Europe.']);
  expect(vacancyChecks('От 3 лет опыта. Дозвіл на роботу. Англійська B2.')).toHaveLength(3);
  expect(vacancyChecks('React required.')).toEqual([]);
});
