import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { fromProfile, profileSchema, type Requirement } from '../apps/api/src/resume.domain';
import { refreshDraft, profileChanges } from '../apps/api/src/resume-refresh';
import { verifyFacts } from '../apps/api/src/resume-verification';
import { compareProposal } from '../apps/web/lib/proposal';
import type { Draft } from '../apps/web/lib/resume';

const [a, b, c, d] = ['React', 'JavaScript', 'Postgres', 'Rust'].map((title) => ({
  id: randomUUID(),
  title,
  kind: 'skill' as const,
  text: title + ' services',
  approved: true,
  context: '',
}));
const old = profileSchema.parse({
  name: 'Alex Morgan',
  phone: '',
  email: '',
  location: '',
  headline: 'Engineer',
  website: '',
  facts: [a, b, c],
});
const live = profileSchema.parse({
  ...old,
  location: 'Kyiv',
  headline: 'Developer',
  facts: [{ ...a, text: 'Docker', title: 'Containers' }, { ...b, approved: false }, c, d],
});
const content = fromProfile(old);
const requirement: Requirement = {
  id: randomUUID(),
  quote: 'JavaScript required',
  kind: 'mandatory',
  state: 'supported',
  factIds: [b.id],
};
it('checks preserved wording against new evidence and reconciles each change once', () => {
  expect(profileChanges(old, live, content).map((f) => f.key)).toEqual([
    'contacts',
    'headline',
    a.id,
    b.id,
    d.id,
  ]);
  const first = refreshDraft(old, live, content, [requirement], a.id, true);
  expect(first.complete).toBe(false);
  expect(first.content).toEqual(content);
  expect(verifyFacts(fromProfile(first.profileSnapshot), first.content)).toMatchObject([
    { value: 'React' },
    { value: 'React' },
  ]);
  const second = refreshDraft(
    first.profileSnapshot,
    live,
    first.content,
    first.requirements,
    'all',
    false,
  );
  expect(second.complete).toBe(true);
  expect(second.content.blocks.map((b) => b.factId)).toEqual([a.id, c.id]);
  expect(second.content.blocks[0].text).toBe(a.text);
  expect(second.content.headline).toBe('Developer');
  expect(second.profileSnapshot).toEqual(live);
  expect(second.requirements[0]).toMatchObject({ state: 'needs_confirmation', factIds: [] });
  expect(profileChanges(second.profileSnapshot, live, second.content)).toEqual([]);
});
it('never retains withdrawn evidence or silently empties the resume', () => {
  expect(() => refreshDraft(old, live, content, [], b.id, true)).toThrow('Choose');
  expect(() =>
    refreshDraft(old, live, { ...content, blocks: [content.blocks[1]] }, [], 'all', false),
  ).toThrow('replacement');
  expect(refreshDraft(old, live, content, [], 'all', false).content.blocks[0].text).toBe('Docker');
  expect(refreshDraft(old, live, content, [], 'contacts', false).profileSnapshot.location).toBe(
    'Kyiv',
  );
  expect(refreshDraft(old, old, content, [], 'all', false).complete).toBeTruthy();
});
it('keeps rejected edits, omissions and requirements when accepting only one change', () => {
  const review = compareProposal(
    { content, profileSnapshot: old, requirements: [requirement] } as Draft,
    {
      headline: { factId: a.id, text: 'React' },
      blocks: [
        { factId: c.id, text: 'Postgres' },
        { factId: a.id, text: 'React' },
      ],
      requirements: [{ quote: 'Docker', kind: 'preferred', state: 'unsupported', factIds: [] }],
      revision: 1,
      skipped: 0,
    },
  );
  expect(review.edits.map((e) => e.key)).toContain('order');
  expect(review.apply(() => false)).toEqual({ content, requirements: [requirement] });
  const partial = review.apply((k) => k === a.id);
  expect(partial.content.blocks.map((b) => b.text)).toEqual(['React', b.text, c.text]);
  expect(partial.content.headline).toBe('Engineer');
  expect(partial.requirements).toEqual([requirement]);
  const all = review.apply(() => true);
  expect(all.content.blocks.map((b) => b.factId)).toEqual([c.id, a.id]);
  expect(all.content.headline).toBe('React');
  expect(all.requirements.map((r) => r.quote)).toEqual(['Docker']);
  const own = review.apply((k) => k !== c.id, { [a.id]: 'My React', [c.id]: 'No', headline: 'Me' });
  expect(own.content.headline).toBe('Me');
  expect(own.content.blocks.find((b) => b.factId === a.id)?.text).toBe('My React');
  expect(own.content.blocks.find((b) => b.factId === c.id)?.text).toBe(c.text);
});
