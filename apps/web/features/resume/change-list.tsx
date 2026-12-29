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
          <div className="diff-grid">
            <div className="diff-before">
              <small>{t('Before')}</small>
              <p>{c.before || t('Not included')}</p>
            </div>
            <div className="diff-after">
              <small>{t('After')}</small>
              <p>{c.after || t('Not included')}</p>
            </div>
          </div>
        </article>
      ))}
    </div>
  ) : (
    <p className="muted">{t('No wording changes from the baseline.')}</p>
  );
}
