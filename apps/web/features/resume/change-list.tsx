'use client';
import type { Change } from '../../lib/resume';
import { useLocale } from '../../components/locale';

export function ChangeList({ changes }: { changes: Change[] }) {
  const { t } = useLocale();
  return changes.length ? (
    <div className="change-list">
      {changes.map((c, index) => (
        <article key={index}>
          <strong>{t('Change {number}', { number: index + 1 })}</strong>
          <Comparison before={c.before} after={c.after} />
        </article>
      ))}
    </div>
  ) : (
    <p className="muted">{t('No wording changes from the baseline.')}</p>
  );
}

export function Comparison({ before, after }: { before: string; after: string }) {
  const { t } = useLocale();
  return (
    <div className="diff-grid">
      <div className="diff-before">
        <small>{t('Before')}</small>
        <p>{before || t('Not included')}</p>
      </div>
      <div className="diff-after">
        <small>{t('After')}</small>
        <p>{after || t('Not included')}</p>
      </div>
    </div>
  );
}
