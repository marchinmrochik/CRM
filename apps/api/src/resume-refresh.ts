import { BadRequestException } from '@nestjs/common';
import {
  contentSchema,
  fromProfile,
  profileSchema,
  type ProfileContent,
  type Requirement,
  type ResumeContent,
} from './resume.domain';

const contactFields = ['name', 'email', 'phone', 'location', 'website'] as const;
type ProfileChange = { key: string; before: string; after: string; canKeep: boolean };
const contacts = (p: ProfileContent) =>
  contactFields
    .map((field) => p[field])
    .filter(Boolean)
    .join('\n');
const describe = (b?: ResumeContent['blocks'][number]) =>
  b ? [b.title, b.context, b.text].filter(Boolean).join('\n') : '';

export function profileChanges(old: ProfileContent, live: ProfileContent, content: ResumeContent) {
  const changes: ProfileChange[] = [];
  if (contactFields.some((field) => old[field] !== live[field]))
    changes.push({ key: 'contacts', before: contacts(old), after: contacts(live), canKeep: false });
  if (old.headline !== live.headline)
    changes.push({
      key: 'headline',
      before: content.headline,
      after: live.headline,
      canKeep: true,
    });
  const previous = new Map(fromProfile(old).blocks.map((b) => [b.factId, b]));
  const next = new Map(fromProfile(live).blocks.map((b) => [b.factId, b]));
  for (const key of new Set([...previous.keys(), ...next.keys()])) {
    const a = previous.get(key),
      b = next.get(key);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const used = content.blocks.find((block) => block.factId === key);
    changes.push({
      key,
      before: describe(used ?? a),
      after: describe(b),
      canKeep: !!used && used.kind === b?.kind,
    });
  }
  return changes;
}

// A partially updated snapshot stays on its old revision until all visible changes are reviewed.
export function refreshDraft(
  old: ProfileContent,
  live: ProfileContent,
  content: ResumeContent,
  requirements: Requirement[],
  key: string,
  keep: boolean,
) {
  const changes = profileChanges(old, live, content);
  const selected = changes.filter((c) => key === 'all' || key === c.key);
  if ((key !== 'all' && !selected.length) || (keep && (key === 'all' || !selected[0]?.canKeep)))
    throw new BadRequestException('Choose a current profile change.');
  const ids = new Set(selected.map((c) => c.key));
  const facts = [
    ...old.facts.filter((f) => f.approved && !ids.has(f.id)),
    ...live.facts.filter((f) => f.approved && ids.has(f.id)),
  ];
  const complete = changes.length === selected.length;
  const merged = { ...old, facts };
  if (ids.has('contacts')) for (const field of contactFields) merged[field] = live[field];
  if (ids.has('headline')) merged.headline = live.headline;
  const profile = profileSchema.safeParse(complete ? live : merged);
  if (!profile.success) throw new BadRequestException('These facts must be updated together.');
  const blocks = new Map(fromProfile(profile.data).blocks.map((b) => [b.factId, b]));
  const updated = content.blocks.flatMap((b) => {
    if (!ids.has(b.factId) || keep) return [b];
    const replacement = blocks.get(b.factId);
    return replacement ? [replacement] : [];
  });
  if (!updated.length)
    throw new BadRequestException('Add a confirmed replacement before removing the last section.');
  const parsed = contentSchema.safeParse({
    headline: ids.has('headline') && !keep ? live.headline : content.headline,
    blocks: updated,
  });
  if (!parsed.success)
    throw new BadRequestException('Shorten the draft before updating these facts.');
  return {
    complete,
    profileSnapshot: profile.data,
    content: parsed.data,
    requirements: requirements.map((r) =>
      r.factIds.some((id) => ids.has(id))
        ? {
            ...r,
            state: 'needs_confirmation' as const,
            factIds: r.factIds.filter((id) => blocks.has(id)),
          }
        : r,
    ),
  };
}
