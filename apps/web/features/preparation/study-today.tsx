'use client';
import Link from 'next/link';
import { api } from '../../lib/api';
import type { StudyState } from '../../lib/preparation';
import { useAction } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { MoreQuestions } from './more-questions';
import { useStudyPlan } from './queries';
import './preparation.css';

/** Today's study work with one main action. */
export function StudyToday({ study }: { study: StudyState }) {
  const { t } = useLocale();
  const { error, run } = useAction();
  const { plan } = study;
  if (!plan) return null;
  const { work } = plan;
  const left = work.reviews + work.fresh;
  const postponed = work.postponed.reviews + work.postponed.fresh;
  const card = (title: string, text: string, action?: React.ReactNode) => (
    <section className="panel next-step">
      <p className="eyebrow">{t('Study today')}</p>
      <h2>{title}</h2>
      <p>{text}</p>
      {postponed > 0 && (
        <p className="muted">
          {t(
            'Postponed, because it does not fit into your minutes: repetitions — {reviews}, new questions — {fresh}.',
            { reviews: work.postponed.reviews, fresh: work.postponed.fresh },
          )}
        </p>
      )}
      <ErrorNotice error={error} />
      {action && <div className="button-row">{action}</div>}
    </section>
  );
  const link = (href: string, label: string) => (
    <Link className="button primary" href={href}>
      {label}
    </Link>
  );
  if (plan.status === 'finished')
    return card(
      t('The date of your plan has come'),
      t('Choose a new date to continue. Everything you learned is kept.'),
      link('/preparation/plan', t('Choose a new date')),
    );
  if (plan.status === 'paused')
    return card(
      t('Your plan is paused'),
      t('When you resume, the remaining work is spread over the days that are left.'),
      <button
        className="button primary"
        onClick={() =>
          void run(() => api('preparation/plan/pause', { version: plan.version, paused: false }))
        }
      >
        {t('Resume plan')}
      </button>,
    );
  if (left)
    return card(
      t('Questions for today: {count}', { count: left }),
      t('To repeat: {reviews} · New: {fresh} · About {minutes} min', {
        reviews: work.reviews,
        fresh: work.fresh,
        minutes: left * plan.minutesPerQuestion,
      }),
      link('/preparation/session', work.answered ? t('Continue studying') : t('Start studying')),
    );
  if (work.answered)
    return card(
      t('Done for today'),
      t('Questions answered: {count}. Come back tomorrow.', { count: work.answered }),
    );
  if (study.available === study.learned && plan.missing > 0)
    return study.drafts
      ? card(
          t('Check the draft questions'),
          t('Approve the questions you want to learn. Drafts are not used for studying.'),
          link('/preparation/questions?state=draft', t('Open drafts')),
        )
      : card(
          t('Add questions'),
          t('There is nothing new to learn yet. Questions missing from your plan: {count}.', {
            count: plan.missing,
          }),
          <MoreQuestions className="button primary" />,
        );
  return card(t('Nothing to study today'), t('The next questions come in the following days.'));
}
/** The same work for pages of other sections. Shows nothing until there is a plan. */
export function StudyBlock() {
  const study = useStudyPlan();
  return study.data ? <StudyToday study={study.data} /> : <ErrorNotice error={study.error} />;
}
