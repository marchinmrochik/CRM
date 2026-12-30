'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { api } from '../../lib/api';
import type { Draft } from '../../lib/resume';

import { Comparison } from './change-list';
export function ProfileUpdates({ draft, disabled }: { draft: Draft; disabled: boolean }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const updates = draft.updates;
  if (!updates) return null;
  async function sync(key: string, keep = false) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<Draft>('resume-drafts/' + draft.id + '/refresh', {
        key,
        keep,
        revision: draft.revision,
        profileRevision: updates?.revision,
      });
      client.setQueryData(['resume-draft', draft.id], result);
      void client.invalidateQueries({ queryKey: ['resume-drafts'] });
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Request failed.'));
      void client.invalidateQueries({ queryKey: ['resume-draft', draft.id] });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel profile-updates">
      <h2>{t('Profile updates')}</h2>
      <p>
        {t(
          'Review changes before exporting. Updating replaces the wording in the draft. New facts become available under Add approved fact.',
        )}
      </p>
      {updates.changes.map((c) => (
        <article className="proposal-row" key={c.key}>
          <strong>
            {c.key === 'contacts'
              ? t('Profile contacts')
              : c.key === 'headline'
                ? t('Professional headline')
                : !c.after
                  ? t('No longer approved')
                  : !c.before
                    ? t('New approved fact')
                    : t('Changed fact')}
          </strong>
          <Comparison before={c.before} after={c.after} />
          <div className="button-row">
            <button
              type="button"
              className="button"
              disabled={disabled || busy}
              onClick={() => void sync(c.key)}
            >
              {t('Apply this update')}
            </button>
            {c.canKeep && (
              <button
                type="button"
                className="button"
                disabled={disabled || busy}
                onClick={() => void sync(c.key, true)}
              >
                {t('Keep wording and recheck')}
              </button>
            )}
          </div>
        </article>
      ))}
      {!updates.changes.length && <p>{t('The approved content is unchanged.')}</p>}
      <ErrorNotice error={error} />
      <button
        className="button primary"
        type="button"
        disabled={disabled || busy}
        onClick={() => void sync('all')}
      >
        {t('Apply all profile updates')}
      </button>
    </section>
  );
}
