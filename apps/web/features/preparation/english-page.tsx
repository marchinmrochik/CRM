'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import {
  browserTimezone,
  cardKinds,
  englishLevels,
  nextCard,
  practiceAddress,
  type CardKind,
  type EnglishCard,
  type EnglishLevel,
  type EnglishState,
} from '../../lib/english';
import { gradeNames } from '../../lib/preparation';
import { useAction, useRefresh } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field, Form } from '../../components/ui';
import './preparation.css';

export const englishQuery = {
  queryKey: ['english'],
  queryFn: () =>
    api<EnglishState>(`english?${new URLSearchParams({ timezone: browserTimezone() })}`),
};
export function EnglishPage() {
  const { t } = useLocale();
  const query = useQuery(englishQuery);
  const { cards, answeredToday = 0 } = query.data ?? {};
  const next = cards && nextCard(cards);
  const due = cards?.filter((card) => card.state === 'due').length ?? 0;
  const fresh = cards?.filter((card) => card.state === 'new').length ?? 0;
  return (
    <>
      <PageHeader
        title={t('English')}
        subtitle={t('Practise what you say about yourself and your work.')}
      />
      <ErrorNotice error={query.error} />
      {!cards && !query.error && <p role="status">{t('Loading your preparation…')}</p>}
      {cards && (
        <>
          <section className="panel next-step">
            <p className="eyebrow">{t('Practice today')}</p>
            <h2>
              {next
                ? t('To repeat: {due} · New: {fresh}', { due, fresh })
                : t('Nothing to repeat today')}
            </h2>
            <p>{t('Practised today: {count}', { count: answeredToday })}</p>
            {next && (
              <div className="button-row">
                <Link className="button primary" href={practiceAddress(next.key)}>
                  {t('Practise')}
                </Link>
              </div>
            )}
          </section>
          <Level level={query.data!.level} />
          {(Object.keys(cardKinds) as CardKind[]).map((kind) => (
            <Cards key={kind} kind={kind} cards={cards.filter((card) => card.kind === kind)} />
          ))}
          <NewCard />
        </>
      )}
    </>
  );
}
function Level({ level }: { level: EnglishLevel }) {
  const { t } = useLocale();
  const { error, run } = useAction();
  return (
    <section className="panel settings-field">
      <Field label={t('Your level of English')}>
        <select
          value={level}
          onChange={(event) => {
            const value = { level: event.target.value };
            void run(async () => {
              const { version } = await api<{ version: number }>('settings/application.english');
              await api('settings/application.english', { version, value }, 'PUT');
            });
          }}
        >
          {Object.entries(englishLevels).map(([value, text]) => (
            <option key={value} value={value}>
              {t(text)}
            </option>
          ))}
        </select>
      </Field>
      <p className="hint">{t('The level decides which cards you see and how AI corrects you.')}</p>
      <ErrorNotice error={error} />
    </section>
  );
}
function Cards({ kind, cards }: { kind: CardKind; cards: EnglishCard[] }) {
  const { t, day } = useLocale();
  const { error, run } = useAction();
  if (!cards.length)
    return kind === 'experience' ? (
      <section className="panel">
        <h2>{t(cardKinds[kind])}</h2>
        <p className="muted">
          {t('Questions about your work appear here from the confirmed facts of your profile.')}{' '}
          <Link href="/resume/profile">{t('Open profile')}</Link>
        </p>
      </section>
    ) : null;
  const own = kind === 'own' || kind === 'mistake';
  return (
    <section className="panel">
      <h2>{t(cardKinds[kind])}</h2>
      <ErrorNotice error={error} />
      <ul className="topic-list">
        {cards.map((card) => (
          <li key={card.key}>
            <Link href={practiceAddress(card.key)} lang="en">
              {card.prompt}
            </Link>
            <span className="topic-counts">
              {card.lastGrade && <span>{t(gradeNames[card.lastGrade])}</span>}
              <span>
                {card.state === 'new'
                  ? t('New')
                  : card.state === 'due'
                    ? t('Repeat today')
                    : t('Next: {date}', { date: day(card.dueOn!) })}
              </span>
              {own && (
                <button
                  className="text-button danger"
                  aria-label={t('Delete card: {text}', { text: card.prompt })}
                  onClick={async () => {
                    if (
                      await ask({ text: t('Delete this card?'), action: t('Delete'), danger: true })
                    )
                      void run(() => api(`english/cards/${card.key}`, {}, 'DELETE'));
                  }}
                >
                  {t('Delete')}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
function NewCard() {
  const { t } = useLocale();
  const refresh = useRefresh();
  const [added, setAdded] = useState(0);
  return (
    <section className="panel settings-field">
      <h2>{t('Add your own card')}</h2>
      <Form
        key={added}
        protectEdits
        submit={t('Add card')}
        onSubmit={async (data) => {
          await api('english/cards', {
            prompt: String(data.get('prompt')),
            points: String(data.get('points'))
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
          });
          await refresh();
          setAdded(added + 1);
        }}
      >
        <Field label={t('Question or phrase in English')}>
          <textarea name="prompt" rows={2} maxLength={1000} required />
        </Field>
        <Field label={t('What to mention, one point per line (optional)')}>
          <textarea name="points" rows={3} maxLength={5000} />
        </Field>
      </Form>
      {added > 0 && <p role="status">{t('Card added.')}</p>}
    </section>
  );
}
