'use client';
import { useQuery } from '@tanstack/react-query';
import { api, type Application, type Resume } from '../../lib/api';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ResumeFile } from './application-documents';
import { CoverLetter } from './cover-letter';
import { StatusForm } from './status-form';

/** The PDF is attached. The owner sends it on the site and records that here. */
export function PacketReady({ application: a }: { application: Application }) {
  const { t } = useLocale();
  const refresh = useRefresh();
  const resumes = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('resumes') });
  return (
    <div className="detail-grid">
      <section className="panel">
        <h2>{t('Ready to send')}</h2>
        <p className="muted">
          {t('Download the PDF, send it yourself on the site of the vacancy, then mark it here.')}
        </p>
        <ResumeFile resume={a.resume!} />
        {a.url && (
          <p>
            <a href={a.url} target="_blank" rel="noreferrer">
              {t('Open original listing ↗')}
            </a>
          </p>
        )}
        <StatusForm
          key={`${a.revision} ${a.resume!.id}`}
          application={{ ...a, resumeId: a.resume!.id }}
          status="applied"
          resumes={resumes.data}
          submit={t('Mark as sent')}
          onDone={() => void refresh()}
        />
      </section>
      <CoverLetter application={a} />
    </div>
  );
}
