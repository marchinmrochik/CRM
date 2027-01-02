'use client';
import Link from 'next/link';
import { useLocale } from '../../components/locale';
import { FormActions } from '../../components/ui';
import { useResumeHref } from './links';

/** Without a confirmed fact there is nothing to make a resume from. */
export function ProfileNeeded({ empty }: { empty: boolean }) {
  const { t } = useLocale();
  const resumeHref = useResumeHref();
  return (
    <>
      <p>
        <strong>
          {t(
            empty
              ? 'A resume is made from your profile, and it is still empty.'
              : 'No fact of your profile is confirmed yet.',
          )}
        </strong>
      </p>
      <p className="muted">
        {t(
          empty
            ? 'Load a PDF resume into it or write the facts yourself. A file in the resume library does not fill the profile.'
            : 'Open the profile and tick the facts that are true. Only they can enter a resume.',
        )}
      </p>
      <FormActions>
        <Link className="button primary" href={resumeHref('profile')}>
          {t(empty ? 'Fill in the profile' : 'Confirm the facts')}
        </Link>
      </FormActions>
    </>
  );
}
