'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Play } from 'lucide-react';
import { api, type Overview } from '../../lib/api';
import type { DraftSummary, Profile } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { quickAdd } from '../applications/quick-entry';
import { useStudyPlan } from '../preparation/queries';

const storageKey = 'jobhunt.first-steps';

/**
 * The path through the app. Stays until every step is done or the owner hides it. At the `start`
 * the page has nothing else to show, so it cannot be hidden.
 */
export function FirstSteps({ start = false }: { start?: boolean }) {
  const { t } = useLocale();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(storageKey) === 'hidden');
    } catch {
      setHidden(false);
    }
  }, []);
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('overview') });
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: () => api<Profile | null>('profile'),
  });
  const drafts = useQuery({
    queryKey: ['resume-drafts'],
    queryFn: () => api<DraftSummary[]>('resume-drafts'),
  });
  const study = useStudyPlan();
  if (
    (hidden && !start) ||
    !overview.data ||
    profile.data === undefined ||
    !drafts.data ||
    !study.data
  )
    return null;
  const steps = [
    {
      title: 'Fill in the profile',
      text: 'Load a PDF resume or write the facts yourself, then confirm them.',
      href: '/resume/profile',
      done: !!profile.data?.content.facts.some((fact) => fact.approved),
    },
    {
      title: 'Add a vacancy',
      text: 'Paste the link and the description.',
      done: overview.data.groups.length > 0,
    },
    {
      title: 'Make a resume for it',
      text: 'The app chooses your facts for the requirements, you edit and get a PDF.',
      href: '/resume?create=true',
      done: drafts.data.some((draft) => draft.versions.length > 0),
    },
    {
      title: 'Start training',
      text: 'The question bank is ready: choose the topics and the date.',
      href: '/preparation',
      done: !!study.data.plan,
    },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('Where to start')}</h2>
        <div className="button-row">
          <Link className="button" href="/demo">
            <Play size={15} aria-hidden="true" />
            {t('Watch the demo')}
          </Link>
          {!start && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setHidden(true);
                try {
                  localStorage.setItem(storageKey, 'hidden');
                } catch {
                  /* The steps come back after a reload. */
                }
              }}
            >
              {t('Hide')}
            </button>
          )}
        </div>
      </div>
      <ol className="first-steps">
        {steps.map(({ href, title, text, done }, index) => (
          <li key={title} className={done ? 'done' : undefined}>
            <span className="step-mark" aria-hidden="true">
              {done ? <Check size={16} /> : index + 1}
            </span>
            <div>
              {href ? (
                <Link href={href}>{t(title)}</Link>
              ) : (
                <button type="button" className="text-button" onClick={quickAdd}>
                  {t(title)}
                </button>
              )}
              {done && <span className="visually-hidden"> ({t('Done')})</span>}
              <span className="muted">{t(text)}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
