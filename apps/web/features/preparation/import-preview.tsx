'use client';
import { useState } from 'react';
import { levelNames, languageNames, type ImportRecord } from '../../lib/preparation';
import { useLocale } from '../../components/locale';

const shown = 100;
export function ImportPreview({
  records,
  pending,
  onImport,
}: {
  records: ImportRecord[];
  pending: boolean;
  onImport: (partial: boolean) => void;
}) {
  const { t, label } = useLocale();
  const [partial, setPartial] = useState(false);
  const fresh = records.filter((record) => record.status === 'new');
  const unusable = records.filter((record) => record.status !== 'new');
  const count = (status: string) => records.filter((record) => record.status === status).length;
  const drafts = fresh.filter((record) => record.state === 'draft').length;
  return (
    <div className="import-preview">
      <h3>{t('In this file')}</h3>
      <p role="status">
        {t('New: {fresh} · Repeated: {repeated} · With errors: {invalid}', {
          fresh: fresh.length,
          repeated: count('duplicate'),
          invalid: count('invalid'),
        })}
      </p>
      {!!unusable.length && (
        <>
          <h3>{t('Cannot be imported')}</h3>
          <ul className="import-records">
            {unusable.map((record) => (
              <li key={record.number}>
                <strong>
                  {t('Question {number}', { number: record.number })}
                  {record.wording && `: ${record.wording}`}
                </strong>
                {record.problems.map((problem) => (
                  <span key={problem.field}>
                    {problem.field && <b>{problem.field}</b>} {t(problem.message)}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      {!!fresh.length && (
        <>
          <details>
            <summary>{t('Show new questions')}</summary>
            <ul className="import-records">
              {fresh.slice(0, shown).map((record) => (
                <li key={record.number}>
                  <strong>{record.wording}</strong>
                  <span>
                    {[
                      record.level && levelNames[record.level],
                      record.language && languageNames[record.language],
                      record.state && label(record.state),
                    ].join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
            {fresh.length > shown && (
              <p className="muted">{t('The first {count} are shown.', { count: shown })}</p>
            )}
          </details>
          <p className="muted">
            {t('Approved: {approved}. Drafts to check: {drafts}.', {
              approved: fresh.length - drafts,
              drafts,
            })}
          </p>
          {!!unusable.length && (
            <label className="check">
              <input
                type="checkbox"
                checked={partial}
                onChange={(event) => setPartial(event.target.checked)}
              />
              {t('Import the new questions and leave out the others: {count}', {
                count: unusable.length,
              })}
            </label>
          )}
          <button
            className="button primary"
            disabled={pending || (!!unusable.length && !partial)}
            onClick={() => onImport(partial)}
          >
            {pending ? t('Importing…') : t('Import questions: {count}', { count: fresh.length })}
          </button>
        </>
      )}
    </div>
  );
}
