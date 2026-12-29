'use client';
import type { Technology } from '../../lib/preparation';
import { useLocale } from '../../components/locale';

const fields = [
  ['technology', 'Key of a technology or shared topic from the list below.'],
  ['level', 'junior, middle or senior.'],
  ['language', 'Language of the question: en, ru or uk.'],
  ['wordings', 'List of one to three wordings of the question, up to 1000 characters each.'],
  ['keyPoints', 'List of one to twelve key points of a good answer, up to 500 characters each.'],
  ['sourceUrl', 'Optional. Link to the source.'],
  ['state', 'Optional. draft or approved; without it the question is a draft.'],
];
export function FileFormat({ technologies }: { technologies: Technology[] }) {
  const { t, locale } = useLocale();
  return (
    <section className="panel">
      <div className="section-title">
        <h2>{t('File format')}</h2>
        <a className="button" href="/api/v1/preparation/questions/template" download>
          {t('Download a template ↓')}
        </a>
      </div>
      <p>{t('The file has this structure:')}</p>
      <code>{'{ "format": "jobhunt-questions", "version": 1, "questions": [ … ] }'}</code>
      <p>{t('Each item of the "questions" list has these fields:')}</p>
      <dl className="file-format">
        {fields.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{t(text)}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">
        {t(
          'A question counts as repeated when the same wording is already saved for this topic and language.',
        )}
      </p>
      <details>
        <summary>{t('Technology keys')}</summary>
        <dl className="file-format">
          {technologies.map((technology) => (
            <div key={technology.id}>
              <dt>{technology.key}</dt>
              <dd>{technology.names[locale]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
