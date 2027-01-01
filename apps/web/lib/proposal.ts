import type { Block, Draft, Requirement } from './resume';

type Wording = { factId: string; text: string; newWords?: string[] };
export interface Proposal {
  revision: number;
  headline: Wording | null;
  blocks: Wording[];
  requirements: Omit<Requirement, 'id'>[];
  skipped: number;
  kept?: number;
}
/** `text` is the part that AI has written. The owner can change it before saving. */
type Edit = {
  key: string;
  before: string;
  after: string;
  place?: string;
  text?: string;
  newWords?: string[];
};
const place = (b: Block) => [b.title, b.context].filter(Boolean).join('\n');
const describe = (b?: Block) => (b ? [place(b), b.text].filter(Boolean).join('\n') : '');

export function compareProposal(draft: Draft, proposal: Proposal) {
  const edits: Edit[] = [];
  const facts = new Map(
    draft.profileSnapshot.facts.filter((f) => f.approved).map((f) => [f.id, f]),
  );
  const before = draft.content;
  const added = new Map(proposal.blocks.map((b) => [b.factId, b.newWords]));
  const blocks = proposal.blocks.map(({ factId, text }) => {
    const f = facts.get(factId)!;
    return { factId, text, kind: f.kind, title: f.title, context: f.context };
  });
  const previous = new Map(before.blocks.map((b) => [b.factId, b]));
  const next = new Map(blocks.map((b) => [b.factId, b]));
  const headline = proposal.headline?.text ?? before.headline;
  if (headline !== before.headline)
    edits.push({
      key: 'headline',
      before: before.headline,
      after: headline,
      text: headline,
      newWords: proposal.headline?.newWords,
    });
  for (const key of new Set([...previous.keys(), ...next.keys()])) {
    const a = previous.get(key),
      b = next.get(key);
    if (describe(a) === describe(b)) continue;
    // The place is shown only when it changes too, so that the eye goes to the wording.
    const moved = !a || !b || place(a) !== place(b);
    edits.push({
      key,
      before: moved ? describe(a) : a.text,
      after: moved ? describe(b) : b.text,
      place: moved && b ? place(b) : '',
      text: b?.text,
      newWords: added.get(key),
    });
  }
  const order = before.blocks.filter((b) => next.has(b.factId));
  const reordered = blocks.filter((b) => previous.has(b.factId));
  if (order.some((b, i) => b.factId !== reordered[i].factId))
    edits.push({
      key: 'order',
      before: order.map((b) => b.title).join(' → '),
      after: reordered.map((b) => b.title).join(' → '),
    });

  const pending = new Set(draft.requirements);
  const rows: { before?: Requirement; after?: Omit<Requirement, 'id'> }[] =
    proposal.requirements.map((after) => {
      const original = Array.from(pending).find((r) => r.quote === after.quote);
      if (original) pending.delete(original);
      return { before: original, after };
    });
  for (const before of pending) rows.push({ before });

  /** `texts` holds the wordings that the owner changed. */
  function apply(accept: (key: string) => boolean, texts: Record<string, string> = {}) {
    const selected = new Map(previous);
    for (const { key } of edits) {
      if (!accept(key)) continue;
      const b = next.get(key);
      if (b) selected.set(key, { ...b, text: texts[key] ?? b.text });
      else selected.delete(key);
    }
    const arranged = accept('order')
      ? [...next.keys(), ...previous.keys()]
      : [...previous.keys(), ...next.keys()];
    const result = Array.from(new Set(arranged)).flatMap((id) => selected.get(id) ?? []);
    const requirements = rows.flatMap(({ before, after }, i) => {
      if (!accept('requirement-' + i)) return before ? [before] : [];
      return after ? [{ ...after, id: before?.id ?? crypto.randomUUID() }] : [];
    });
    return {
      content: {
        headline: accept('headline') ? (texts.headline ?? headline) : before.headline,
        blocks: result,
      },
      requirements,
    };
  }
  return { edits, rows, apply };
}
