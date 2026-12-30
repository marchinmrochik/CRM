'use client';
import Link from 'next/link';
import { gradeNames, type StudyPlan, type StudyState } from '../../lib/preparation';
import { useLocale } from '../../components/locale';
import { MoreQuestions } from './more-questions';

export function StudyProgress({ study, plan }: { study: StudyState; plan: StudyPlan }) {
  const { t, day } = useLocale();
  const { schedule } = plan;
  const total = Math.max(plan.questions, study.learned);
  const learned = t('Learned: {count} of {total}', { count: study.learned, total });
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Progress')}</h2>
        <Link href="/preparation/plan">{t('Change plan')}</Link>
      </div>
      <progress className="study-progress" value={study.learned} max={total} aria-label={learned} />
      <p className="study-facts">
        <strong>{learned}</strong>
        <span>{t('Be ready by {date}', { date: day(plan.targetDate) })}</span>
        {schedule && <span>{t('Days left: {count}', { count: schedule.daysLeft })}</span>}
      </p>
      {schedule && (
        <p className="muted">
          {schedule.phase === 'new'
            ? t('New questions until {date}, then only repetition.', {
                date: day(schedule.lastNewDay),
              })
            : t('No new questions now: the last days are for repetition.')}
        </p>
      )}
      {schedule && !schedule.fits && (
        <p className="info-banner">
          {t('The plan does not fit into the days that are left.')}{' '}
          <Link href="/preparation/plan">{t('See what to change')}</Link>
        </p>
      )}
      {plan.missing > 0 && (
        <p>
          {t('Questions missing from your plan: {count}.', { count: plan.missing })}{' '}
          {study.drafts > 0 ? (
            <Link href="/preparation/questions?state=draft">
              {t('Check drafts: {count}', { count: study.drafts })}
            </Link>
          ) : (
            <MoreQuestions />
          )}
        </p>
      )}
    </section>
  );
}
export function WeakQuestions({
  weak,
  name,
}: {
  weak: StudyPlan['weak'];
  name: (technologyId: string) => string;
}) {
  const { t } = useLocale();
  if (!weak.total) return null;
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Weak questions')}</h2>
        <span className="muted">{t('Total: {count}', { count: weak.total })}</span>
      </div>
      <p className="study-facts">
        {weak.topics.map((topic) => (
          <span key={topic.technologyId}>
            <strong>{name(topic.technologyId)}</strong>{' '}
            {t('questions: {count}', { count: topic.questions })}
            {topic.missed > 0 && ` · ${t('missed key points: {count}', { count: topic.missed })}`}
          </span>
        ))}
      </p>
      <ul className="topic-list">
        {weak.questions.map((question) => (
          <li key={question.id}>
            <Link href={`/preparation/questions/${question.id}`} lang={question.language}>
              {question.wording}
            </Link>
            <span className="topic-counts">
              <span>{name(question.technologyId)}</span>
              <span>{t(gradeNames[question.grade])}</span>
            </span>
            {!!question.missed.length && (
              <span className="topic-others muted">
                {t('Missed last time:')}{' '}
                <span lang={question.language}>{question.missed.join(' · ')}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
