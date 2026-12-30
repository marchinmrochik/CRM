'use client';
import type { Dispatch, SetStateAction } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { Block, Fact, ResumeContent } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Field } from '../../components/ui';

export function DraftContent({
  name,
  onName,
  content,
  onContent,
  facts,
}: {
  name: string;
  onName: (name: string) => void;
  content: ResumeContent;
  onContent: Dispatch<SetStateAction<ResumeContent>>;
  facts: Fact[];
}) {
  const { t, label } = useLocale();
  const block = (id: string, patch: Partial<Block>) =>
    onContent((old) => ({
      ...old,
      blocks: old.blocks.map((b) => (b.factId === id ? { ...b, ...patch } : b)),
    }));
  const move = (index: number, delta: number) =>
    onContent((old) => {
      const blocks = [...old.blocks];
      [blocks[index], blocks[index + delta]] = [blocks[index + delta], blocks[index]];
      return { ...old, blocks };
    });
  return (
    <section className="panel">
      <h2>{t('Resume content')}</h2>
      <Field label={t('Resume name')}>
        <input required maxLength={160} value={name} onChange={(e) => onName(e.target.value)} />
      </Field>
      <Field label={t('Professional headline')}>
        <input
          maxLength={160}
          data-resume-field="fact-headline"
          value={content.headline}
          onChange={(e) => onContent((old) => ({ ...old, headline: e.target.value }))}
        />
      </Field>
      {content.blocks.map((b, index) => {
        const source = facts.find((f) => f.id === b.factId)!;
        return (
          <article className="editor-block" key={b.factId}>
            <div className="section-title">
              <strong>{label(b.kind)}</strong>
              <div className="button-row">
                <button
                  type="button"
                  className="icon-button"
                  disabled={index === 0}
                  aria-label={t('Move block up {number}', { number: index + 1 })}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={index === content.blocks.length - 1}
                  aria-label={t('Move block down {number}', { number: index + 1 })}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t('Remove block {number}', { number: index + 1 })}
                  onClick={() =>
                    onContent((old) => ({
                      ...old,
                      blocks: old.blocks.filter((x) => x.factId !== b.factId),
                    }))
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
            <Field label={t('Section title')}>
              <input
                required
                maxLength={160}
                data-resume-field={'fact-title' + b.factId}
                value={b.title}
                onChange={(e) => block(b.factId, { title: e.target.value })}
              />
            </Field>
            <Field label={t('Company, role and dates / context')}>
              <input
                maxLength={300}
                data-resume-field={'fact-context' + b.factId}
                value={b.context}
                onChange={(e) => block(b.factId, { context: e.target.value })}
              />
            </Field>
            <Field label={t('Resume wording')}>
              <textarea
                required
                rows={4}
                maxLength={2000}
                data-resume-field={'fact-text' + b.factId}
                value={b.text}
                onChange={(e) => block(b.factId, { text: e.target.value })}
              />
            </Field>
            <details className="evidence-source">
              <summary>{t('Approved source fact')}</summary>
              <p>{source.title}</p>
              <p className="description">{source.text}</p>
            </details>
          </article>
        );
      })}
      <Field label={t('Add approved fact')}>
        <select
          value=""
          onChange={(e) => {
            const f = facts.find((f) => f.id === e.target.value);
            if (f)
              onContent((old) => ({
                ...old,
                blocks: [
                  ...old.blocks,
                  {
                    factId: f.id,
                    kind: f.kind,
                    title: f.title,
                    context: f.context,
                    text: f.text,
                  },
                ],
              }));
          }}
        >
          <option value="">{t('Select a fact')}</option>
          {facts
            .filter((f) => !content.blocks.some((b) => b.factId === f.id))
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
        </select>
      </Field>
    </section>
  );
}
