'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '../../lib/api';
import { dayAfter, levelNames, type StudyPlan } from '../../lib/preparation';
import { useAction, useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty, ErrorNotice } from '../../components/ui';
import { useConfirmLeave } from '../../components/unsaved-changes';
import { PlanForm } from './plan-form';
import { useCatalog, useStudyChoice, useStudyPlan } from './queries';
import './preparation.css';

export function PlanPage() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const until = useSearchParams().get('until') ?? '';
  const refresh = useRefresh();
  const catalog = useCatalog();
  const choice = useStudyChoice();
  const study = useStudyPlan();
  const error = catalog.error ?? choice.error ?? study.error;
  const plan = study.data?.plan;
  const topics = choice.data?.topics.map(({ technologyId, level }) => {
    const technology = catalog.data?.technologies.find((item) => item.id === technologyId);
    return `${technology?.names[locale] ?? ''} (${levelNames[level]})`;
  });
  return (
    <>
      <PageHeader
        title={t('Study plan')}
        subtitle={t('Set the date and your time. The work is divided into days for you.')}
      />
      <ErrorNotice error={error} />
      {!error && !(catalog.data && topics && study.data) && (
        <p role="status">{t('Loading your plan…')}</p>
      )}
      {catalog.data && topics && study.data && (
        <>
          {!topics.length && (
            <section className="panel">
              <Empty title={t('Choose what to study')}>
                {t('A plan is made for the topics you choose.')}{' '}
                <Link href="/preparation/topics">{t('Choose topics')}</Link>
              </Empty>
            </section>
          )}
          {plan && plan.status !== 'finished' && <PlanState plan={plan} />}
          {!!topics.length && (
            <PlanForm
              key={plan?.version ?? 0}
              study={study.data}
              topics={topics}
              until={/^\d{4}-\d{2}-\d{2}$/.test(until) && until >= dayAfter(1) ? until : null}
              onSaved={() => {
                void refresh();
                router.push('/preparation');
              }}
            />
          )}
        </>
      )}
    </>
  );
}
function PlanState({ plan }: { plan: StudyPlan }) {
  const { t, day } = useLocale();
  const { error, run } = useAction();
  const confirmLeave = useConfirmLeave();
  const paused = plan.status === 'paused';
  return (
    <section className="panel plan-state">
      <div>
        <p>
          <strong>{paused ? t('Your plan is paused') : t('Your plan is running')}</strong>
          <span className="muted">
            {t('Be ready by {date}', { date: day(plan.targetDate) })} ·{' '}
            {t('Time zone: {name}', { name: plan.timezone })}
          </span>
        </p>
        <button
          className="button"
          onClick={async () => {
            // The form below starts again from the saved plan.
            if (await confirmLeave())
              void run(() =>
                api('preparation/plan/pause', { version: plan.version, paused: !paused }),
              );
          }}
        >
          {paused ? t('Resume plan') : t('Pause plan')}
        </button>
      </div>
      <ErrorNotice error={error} />
    </section>
  );
}
