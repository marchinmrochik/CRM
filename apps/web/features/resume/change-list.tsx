'use client';
import type { Change } from '../../lib/resume';
import { useLocale } from '../../components/locale';

export function ChangeList({
  changes,
  onEdit,
}: {
  changes: Change[];
  /** Leads to the field of a change. */
  onEdit?: (field: string) => void;
}) {
  const { t } = useLocale();
  return changes.length ? (
    <div className="change-list">
      {changes.map((c, index) => (
        <article key={index}>
          <div className="section-title">
            <strong>{t('Change {number}', { number: index + 1 })}</strong>
            {onEdit && c.after && c.field !== 'order' && (
              <button
                type="button"
                className="text-button"
                aria-label={t('Edit change {number}', { number: index + 1 })}
                onClick={() => onEdit(c.field)}
              >
                {t('Edit')}
              </button>
            )}
          </div>
          <Comparison before={c.before} after={c.after} />
        </article>
      ))}
    </div>
  ) : (
    <p className="muted">{t('No wording changes from the baseline.')}</p>
  );
}

/** `children` replace the new text when it can be changed. */
export function Comparison({
  before,
  after,
  children,
}: {
  before: string;
  after: string;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="diff-grid">
      <div className="diff-before">
        <small>{t('Before')}</small>
        <p>{before || t('Not included')}</p>
      </div>
      <div className="diff-after">
        <small>{t(children ? 'After, you can change it' : 'After')}</small>
        {children || <p>{after || t('Not included')}</p>}
      </div>
    </div>
  );
}
