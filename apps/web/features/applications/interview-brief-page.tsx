'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Application } from '../../lib/api';
import { toLines, type Brief } from '../../lib/interview-help';
import { useLocale } from '../../components/locale';
import { NotFound } from '../../components/not-found';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice, Field } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { useCatalog } from '../preparation/queries';
import '../preparation/preparation.css';
import { InterviewTime } from './interview-time';
import './applications.css';
import './interview-help.css';
import { applicationHref } from './links';

const companyQuestions = [
  'What will be my tasks in the first three months?',
  'How is the team organised and how do you make technical decisions?',
  'How do you test and release changes?',
  'What are the biggest problems of the project now?',
  'What are the next steps after this interview?',
];
export function BriefPage({ id }: { id: string }) {
  const { t } = useLocale();
  const application = useQuery({
    queryKey: ['application', id],
    queryFn: () => api<Application>(`applications/${id}`),
  });
  const brief = useQuery({
    queryKey: ['interview-brief', id],
    queryFn: () => api<Brief>(`applications/${id}/brief`),
    refetchOnReconnect: false,
  });
  const error = application.error ?? brief.error;
  if (error instanceof ApiError && error.status === 404)
    return (
      <NotFound
        title={t('Application not found')}
        href="/applications"
        action={t('Back to applications')}
      >
        {t('It may have been deleted, or the link is incomplete.')}
      </NotFound>
    );
  const vacancy = application.data?.vacancySnapshot;
  return (
    <div className="brief">
      <p className="no-print">
        <Link href={applicationHref(id, 'interviews')}>{t('← Back to the application')}</Link>
      </p>
      <PageHeader
        title={vacancy ? `${vacancy.title} · ${vacancy.company}` : t('Before the interview')}
        subtitle={t('Everything for the interview on one page.')}
      />
      <ErrorNotice error={error} />
      {!error && !(application.data && brief.data) && (
        <p role="status">{t('Loading application…')}</p>
      )}
      {application.data && brief.data && (
        <Editor key={brief.data.version} application={application.data} brief={brief.data} />
      )}
    </div>
  );
}
function Editor({ application, brief }: { application: Application; brief: Brief }) {
  const { t, label, locale } = useLocale();
  const client = useQueryClient();
  const catalog = useCatalog();
  const [initial] = useState({
    link: brief.link,
    requirements: brief.requirements.join('\n'),
    questions: (brief.questions ?? companyQuestions.map((text) => t(text))).join('\n'),
    notes: brief.notes,
    exampleIds: brief.exampleIds,
  });
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedChanges(dirty);
  const change = (part: Partial<typeof form>) => {
    setSaved(false);
    setForm({ ...form, ...part });
  };
  const save = async () => {
    setPending(true);
    setError(null);
    try {
      const next = await api<Brief>(
        `applications/${application.id}/brief`,
        {
          version: brief.version,
          link: form.link.trim(),
          requirements: toLines(form.requirements),
          questions: toLines(form.questions),
          exampleIds: form.exampleIds,
          notes: form.notes,
        },
        'PUT',
      );
      client.setQueryData(['interview-brief', application.id], next);
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
    setSaved(true);
  };
  const interview = application.interviews
    .filter((item) => item.status === 'scheduled')
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];
  const topicName = (id: string) =>
    catalog.data?.technologies.find((item) => item.id === id)?.names[locale] ?? '';
  const chosen = brief.examples.filter((example) => form.exampleIds.includes(example.id));
  const others = brief.examples.filter((example) => !form.exampleIds.includes(example.id));
  const toggle = (id: string) =>
    change({
      exampleIds: form.exampleIds.includes(id)
        ? form.exampleIds.filter((item) => item !== id)
        : [...form.exampleIds, id],
    });
  const exampleRow = (example: Brief['examples'][number]) => (
    <li key={example.id}>
      <label className="check">
        <input
          type="checkbox"
          checked={form.exampleIds.includes(example.id)}
          onChange={() => toggle(example.id)}
        />
        <span>
          <strong>{example.title}</strong>
          <span className="description">{example.text}</span>
        </span>
      </label>
    </li>
  );
  return (
    <>
      <section className="panel">
        <h2>{t('Time and link')}</h2>
        {interview ? (
          <p>
            <strong>
              <InterviewTime at={interview.scheduledAt} timezone={interview.timezone} />
            </strong>{' '}
            · {label(interview.type)}
          </p>
        ) : (
          <p className="no-print">
            {t('No interview is scheduled.')}{' '}
            <Link href={applicationHref(application.id, 'interviews')}>{t('Schedule it')}</Link>
          </p>
        )}
        <div className="no-print">
          <Field label={t('Link to the call')}>
            <input
              type="url"
              value={form.link}
              maxLength={2048}
              placeholder="https://"
              onChange={(event) => change({ link: event.target.value })}
            />
          </Field>
        </div>
        {/^https?:\/\//.test(brief.link) && (
          <p>
            <a href={brief.link} target="_blank" rel="noreferrer">
              {brief.link}
            </a>
          </p>
        )}
      </section>
      <section className="panel">
        <h2>{t('What the company needs')}</h2>
        <Lines
          label={t('Main requirements, one per line')}
          value={form.requirements}
          onChange={(requirements) => change({ requirements })}
        />
      </section>
      <section className={`panel${chosen.length ? '' : ' no-print'}`}>
        <h2>{t('My examples')}</h2>
        {brief.examples.length ? (
          <>
            {!chosen.length && <p className="muted">{t('Choose what you want to tell about.')}</p>}
            <ul className="brief-examples">{chosen.map(exampleRow)}</ul>
            {!!others.length && (
              <details className="no-print">
                <summary>
                  {t('Other examples from my profile: {count}', { count: others.length })}
                </summary>
                <ul className="brief-examples">{others.map(exampleRow)}</ul>
              </details>
            )}
          </>
        ) : (
          <p className="muted no-print">
            {t('Examples appear here from the confirmed facts of your profile.')}{' '}
            <Link href="/resume/profile">{t('Open profile')}</Link>
          </p>
        )}
      </section>
      {!!brief.topics.length && (
        <section className="panel">
          <h2>{t('Topics of the vacancy')}</h2>
          <ul className="topic-list">
            {brief.topics.map((topic) => (
              <li key={topic.technologyId}>
                <Link href={`/preparation/questions?technologyId=${topic.technologyId}`}>
                  {topicName(topic.technologyId)}
                </Link>
                <span className="topic-counts">
                  {topic.questions
                    ? t('Learned {learned} of {total}', {
                        learned: topic.learned,
                        total: topic.questions,
                      })
                    : t('No questions yet')}
                </span>
                {!!topic.weak.length && (
                  <div className="weak-list">
                    <strong>{t('Repeat before the interview:')}</strong>
                    <ul>
                      {topic.weak.map((question) => (
                        <li key={question.questionId}>
                          <Link href={`/preparation/questions/${question.questionId}`}>
                            {question.text}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="no-print">
            <Link href="/preparation/interview">{t('Take a mock interview')}</Link>
          </p>
        </section>
      )}
      <section className="panel">
        <h2>{t('My questions to the company')}</h2>
        <Lines
          label={t('Questions, one per line')}
          value={form.questions}
          onChange={(questions) => change({ questions })}
        />
      </section>
      <section className={`panel${form.notes.trim() ? '' : ' no-print'}`}>
        <h2>{t('Notes')}</h2>
        <div className="no-print">
          <Field label={t('Anything else to keep in mind')}>
            <textarea
              rows={4}
              maxLength={10000}
              value={form.notes}
              onChange={(event) => change({ notes: event.target.value })}
            />
          </Field>
        </div>
        <p className="print-only description">{form.notes}</p>
      </section>
      <ErrorNotice error={error} />
      <div className="button-row no-print">
        <button className="button primary" disabled={pending} onClick={() => void save()}>
          {t('Save')}
        </button>
        <button className="button" onClick={() => print()}>
          {t('Print')}
        </button>
        <span role="status">{saved && !error && !dirty && t('Saved.')}</span>
      </div>
    </>
  );
}
/** Edited as text; printed as a list, because a printed text field would cut the text. */
function Lines({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <div className="no-print">
        <Field label={label}>
          <textarea
            rows={Math.min(12, Math.max(4, value.split('\n').length + 1))}
            maxLength={12000}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      </div>
      <ul className="print-only">
        {toLines(value).map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    </>
  );
}
