'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api, type Application, type Resume } from '../../lib/api';
import type { Profile } from '../../lib/resume';
import type { Locale } from '../../lib/translations';
import { useAction, useRefresh } from '../../components/actions';
import { AiStateNote, useAiState } from '../../components/ai-task';
import { useLocale } from '../../components/locale';
import { ErrorNotice, Field } from '../../components/ui';
import { VacancyChecks } from '../../components/vacancy-checks';
import { languageOf, preparePacket } from './packet';
import { ProfileNeeded } from '../resume/profile-needed';
import { StatusForm } from './status-form';

export function PacketStart({ application: a }: { application: Application }) {
  const { t } = useLocale();
  const router = useRouter();
  const refresh = useRefresh();
  const { error, run } = useAction();
  const { description } = a.vacancySnapshot;
  const [language, setLanguage] = useState<Locale>(() => languageOf(description));
  const [busy, setBusy] = useState(false);
  const state = useAiState('resume.tailor');
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('resumes') });
  const prepare = async (consent: boolean) => {
    setBusy(true);
    await run(async () => {
      const { draftId } = await preparePacket(a.id, { revision: a.revision, language, consent });
      if (!consent) router.push(`/resume/drafts/${draftId}?application=${a.id}`);
    });
    setBusy(false);
  };
  const already = (
    <details className="more-fields">
      <summary>{t('I have already sent it, or I have another PDF')}</summary>
      <StatusForm
        application={{ ...a, resumeId: null }}
        status="applied"
        resumes={resumes.data}
        submit={t('Mark as sent')}
        onDone={() => void refresh()}
      />
    </details>
  );
  const ready = state === 'ready';
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api<Profile | null>('profile'),
  });
  if (profile.data !== undefined && !profile.data?.content.facts.some((fact) => fact.approved))
    return (
      <section className="panel packet-start">
        <h2>{t('Prepare the application')}</h2>
        <ProfileNeeded empty={!profile.data} />
        {already}
      </section>
    );
  return (
    <section className="panel packet-start">
      <h2>{t('Prepare the application')}</h2>
      <p>
        {t(
          ready
            ? 'AI suggests a resume from your confirmed facts and a letter. You check both once and get a PDF.'
            : 'Choose the facts for this vacancy, check the wording and get a PDF. A letter can be written here too.',
        )}
      </p>
      <VacancyChecks
        vacancy={{
          description,
          eligibility: a.vacancy.eligibility,
          applications: [{ id: a.id, status: a.status, stopConditions: a.stopConditions ?? null }],
        }}
      />
      <AiStateNote state={state} manual={t('You can prepare everything by hand.')} />
      {ready && (
        <Field label={t('Letter language')}>
          <select
            value={language}
            disabled={busy}
            onChange={(event) => setLanguage(event.target.value as Locale)}
          >
            <option value="en">English</option>
            <option value="ru">Русский</option>
          </select>
        </Field>
      )}
      <ErrorNotice error={error} />
      <div className="button-row">
        {ready && (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => void prepare(true)}
          >
            {t('Prepare with AI')}
          </button>
        )}
        <button
          type="button"
          className={ready ? 'button' : 'button primary'}
          disabled={busy || !state}
          onClick={() => void prepare(false)}
        >
          {t('Prepare by hand')}
        </button>
      </div>
      {ready && <PreparationNote />}
      {already}
    </section>
  );
}
/** Stands next to every button that sends the vacancy and the facts, so a click is a consent. */
export function PreparationNote() {
  const { t } = useLocale();
  return (
    <p className="muted">
      {t(
        'This sends the vacancy and your confirmed facts to the AI provider from the settings. Contact details are left out.',
      )}
    </p>
  );
}
