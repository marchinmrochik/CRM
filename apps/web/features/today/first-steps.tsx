'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api, type Overview } from '../../lib/api';
import { useLocale } from '../../components/locale';

/** Shown until the first application appears. */
export function FirstSteps() {
  const { t } = useLocale();
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('overview') });
  if (!overview.data || overview.data.groups.length) return null;
  const steps = [
    {
      href: '/demo',
      title: 'Watch the demo',
      text: 'The app shows the whole path on three vacancies.',
    },
    {
      href: '/preparation',
      title: 'Start training',
      text: 'The question bank is ready: choose the topics and the date.',
    },
    {
      href: '/resume/profile',
      title: 'Fill in the profile',
      text: 'Resumes for vacancies are made from it.',
    },
  ];
  return (
    <section className="panel">
      <h2>{t('Where to start')}</h2>
      <ol className="first-steps">
        {steps.map(({ href, title, text }) => (
          <li key={href}>
            <Link href={href}>{t(title)}</Link>
            <span className="muted">{t(text)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
