'use client';
import Link from 'next/link';
import { useLocale } from '../../components/locale';
import type { Draft, FactIssue } from '../../lib/resume';
import { useResumeHref } from './links';

const kinds = {
  technology: 'Technology',
  degree: 'Degree',
  date: 'Date',
  number: 'Number',
  employer: 'Employer',
};
const fields = {
  headline: 'Professional headline',
  text: 'Resume wording',
  title: 'Section title',
  context: 'Company, role and dates / context',
};
export function FactIssues({
  issues,
  draft,
  proposal = false,
}: {
  issues?: FactIssue[];
  draft: Draft;
  proposal?: boolean;
}) {
  const { t } = useLocale();
  const href = useResumeHref();
  if (!issues?.length) return null;
  return (
    <section className="fact-issues" role="alert">
      <h3>{t(proposal ? 'Check these suggestions' : 'Unverified facts in the saved draft')}</h3>
      <p>
        {t('Resolve unverified facts before publishing.')}{' '}
        {t(
          'Correct the wording and save again, or confirm the missing information in your profile and create a new draft.',
        )}{' '}
        <Link href={href('profile')}>{t('Open profile')}</Link>
      </p>
      <ul>
        {issues.map(({ factId, field, kind, value }, index) => {
          const source = draft.profileSnapshot.facts.find((f) => f.id === factId);
          const label = [source?.title, t(fields[field])].filter(Boolean).join(' · ');
          return (
            <li key={index}>
              <strong>
                {t(kinds[kind])} · {value}
              </strong>
              {' — '}
              {proposal ? (
                label
              ) : (
                <button
                  type="button"
                  className="fact-target"
                  onClick={() =>
                    document
                      .querySelector<HTMLElement>(
                        '[data-resume-field="fact-' + field + (factId ?? '') + '"]',
                      )
                      ?.focus()
                  }
                >
                  {label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
