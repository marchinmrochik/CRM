import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  profileSchema,
  contentSchema,
  fromProfile,
  evidenceProblem,
  resumeDiff,
  type Requirement,
} from '../apps/api/src/resume.domain';
const id = randomUUID();
const profile = profileSchema.parse({
  name: 'Alex Morgan',
  headline: 'Frontend Engineer',
  email: 'alex@example.com',
  phone: '',
  location: 'Kyiv',
  website: '',
  facts: [
    {
      id,
      kind: 'experience',
      title: 'Frontend Engineer',
      context: 'Northstar Labs | 2020 - 2026',
      text: 'Built React applications.',
      approved: true,
    },
    { id: randomUUID(), kind: 'skill', title: 'Unconfirmed skill', text: 'Rust', approved: false },
  ],
});
describe('Resume evidence and review', () => {
  it('excludes unapproved facts and rejects invented evidence or section category', () => {
    const content = fromProfile(profile);
    expect(content.blocks).toHaveLength(1);
    expect(
      evidenceProblem(
        profile,
        { ...content, blocks: [{ ...content.blocks[0], factId: randomUUID() }] },
        [],
        '',
      ),
    ).toContain('approved profile fact');
    expect(
      evidenceProblem(
        profile,
        { ...content, blocks: [{ ...content.blocks[0], kind: 'education' }] },
        [],
        '',
      ),
    ).toContain('approved profile fact');
  });
  it('requires original quotes and evidence for supported claims; preserves visible gaps', () => {
    const r: Requirement = {
      id: randomUUID(),
      quote: 'React',
      kind: 'mandatory',
      state: 'supported',
      factIds: [],
    };
    const content = fromProfile(profile);
    expect(evidenceProblem(profile, content, [r], 'React and TypeScript')).toBe(
      'Supported requirements need evidence.',
    );
    expect(
      evidenceProblem(profile, content, [{ ...r, factIds: [id] }], 'React and TypeScript'),
    ).toBeNull();
    expect(
      evidenceProblem(
        profile,
        content,
        [{ ...r, quote: 'Fabricated requirement', factIds: [id] }],
        'React and TypeScript',
      ),
    ).toContain('quote');
    expect(
      evidenceProblem(profile, content, [{ ...r, state: 'unsupported' }], 'React and TypeScript'),
    ).toBeNull();
    expect(
      evidenceProblem(
        profile,
        content,
        [{ ...r, state: 'unsupported', factIds: [id] }],
        'React and TypeScript',
      ),
    ).toContain('cannot claim');
  });
  it('captures the exact wording change without mutating baseline; rejects duplicate blocks', () => {
    const before = fromProfile(profile);
    const after = {
      ...before,
      blocks: [{ ...before.blocks[0], text: 'Built accessible React applications.' }],
    };
    expect(resumeDiff(before, after)).toEqual([
      {
        field: `text:${id}`,
        before: 'Built React applications.',
        after: 'Built accessible React applications.',
      },
    ]);
    expect(before.blocks[0].text).toBe('Built React applications.');
    expect(
      contentSchema.safeParse({ ...before, blocks: [...before.blocks, ...before.blocks] }).success,
    ).toBe(false);
  });
});

it('upgrades legacy work text without guessing dates, losing approval or changing evidence IDs', () => {
  const legacy = {
    name: 'Example',
    headline: 'Технічний фахівець',
    email: '',
    phone: '',
    location: '',
    website: '',
    facts: [
      {
        id,
        kind: 'experience',
        title: 'Розробник',
        context: 'Employer — 2010? · Київ',
        text: 'Line one\nРозробка\nТестирование',
        approved: true,
      },
    ],
  };
  const current = profileSchema.parse(legacy);
  expect(current).toMatchObject(legacy);
  expect(current.format).toBe(2);
  expect(current.facts[0].job).toEqual({
    company: '',
    start: '',
    end: '',
    current: false,
    details: legacy.facts[0].context,
    bullets: [{ id, text: legacy.facts[0].text }],
  });
  expect(profileSchema.parse(current)).toEqual(current);
  expect(fromProfile(current).blocks[0]).toMatchObject({
    factId: id,
    context: legacy.facts[0].context,
    text: legacy.facts[0].text,
  });
});
it('validates partial dates and stable bullet IDs and projects approved profile order into drafts', () => {
  const job = {
    company: 'Example',
    details: 'Remote',
    start: '2021',
    end: '',
    current: true,
    bullets: [
      { id: randomUUID(), text: 'One' },
      { id: randomUUID(), text: 'Two' },
    ],
  };
  const parse = (change: Partial<typeof job>) =>
    profileSchema.parse({
      ...profile,
      facts: [
        { id: randomUUID(), kind: 'language', title: 'Українська', text: 'C1', approved: true },
        { ...profile.facts[0], job: { ...job, ...change } },
        { id: randomUUID(), kind: 'project', title: 'Project', text: 'Testing', approved: true },
      ],
    });
  const blocks = fromProfile(parse({})).blocks;
  expect(blocks.map((b) => b.kind)).toEqual(['language', 'experience', 'project']);
  expect(blocks[1]).toMatchObject({
    context: 'Example · 2021 – Present · Remote',
    text: '• One\n• Two',
    factId: id,
  });
  expect(parse({ start: '2021-11', end: '2021', current: false })).toBeTruthy();
  for (const bad of [
    { end: '2022' },
    { start: '2021-13' },
    { start: '2021-11', end: '2021-09', current: false },
    { bullets: [job.bullets[0], job.bullets[0]] },
    { bullets: [] },
    { details: 'x'.repeat(300) },
  ])
    expect(() => parse(bad)).toThrow();
});
