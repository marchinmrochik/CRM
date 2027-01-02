'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { AiUsageReport } from '../../lib/ai-settings';
import { operationTitles } from '../../lib/operations';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

/** Shows which tasks use up the limits of a subscription. */
export function AiUsage() {
  const { t, locale } = useLocale();
  const { data, error } = useQuery({
    queryKey: ['ai-usage'],
    queryFn: () => api<AiUsageReport>('ai/usage'),
  });
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  return (
    <section className="panel settings-panel">
      <h2>{t('What AI has spent')}</h2>
      <ErrorNotice error={error} />
      {data && !data.tasks.length && (
        <p className="muted">
          {t('No finished AI work in the last {days} days.', { days: data.days })}
        </p>
      )}
      {!!data?.tasks.length && (
        <>
          <p className="muted">
            {t(
              'The last {days} days, as the providers counted. One word is about one or two tokens. How much of your limit is left is shown by the program itself: /usage in Claude Code, /status in Codex.',
              { days: data.days },
            )}
          </p>
          <div
            className="table-scroll"
            role="region"
            aria-label={t('What AI has spent')}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {['Task', 'Finished', 'Tokens read', 'Tokens written'].map((title) => (
                    <th key={title} scope="col">
                      {t(title)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.tasks.map(({ task, runs, inputTokens, outputTokens }) => (
                  <tr key={task}>
                    <th scope="row">{t(operationTitles[task] ?? task)}</th>
                    <td>{count(runs)}</td>
                    <td>{count(inputTokens)}</td>
                    <td>{count(outputTokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
