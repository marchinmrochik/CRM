'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ReadAloudSettings } from './read-aloud-settings';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { api } from '../../lib/api';
import type { SpeechModel, SpeechState } from '../../lib/speech-input';
import './settings.css';

const notes: Record<string, string> = {
  'whisper-base': 'Faster. Enough for clear English.',
  'whisper-small': 'Slower and more accurate. Better for Russian.',
};
export function VoicePage() {
  const { t } = useLocale();
  const query = useQuery({
    queryKey: ['speech'],
    queryFn: () => api<SpeechState>('speech'),
    refetchInterval: ({ state }) =>
      state.data?.models.some((model) => model.received !== null) ? 1000 : false,
  });
  const busy = !!query.data?.models.some((model) => model.received !== null);
  return (
    <>
      <PageHeader
        title={t('Voice')}
        subtitle={t('Speak your answers and listen to questions in a mock interview.')}
      />
      <section className="panel settings-panel">
        <h2>{t('Speak your answers')}</h2>
        <p className="muted">
          {t(
            'A speech model turns your voice into text on this computer. Sound is never sent or saved. One model is enough; the better one of those downloaded is used.',
          )}
        </p>
        <ErrorNotice error={query.error} />
        <ul className="speech-models">
          {query.data?.models.map((model) => (
            <Model key={model.id} model={model} busy={busy} changed={() => query.refetch()} />
          ))}
        </ul>
      </section>
      <ReadAloudSettings />
    </>
  );
}
function Model({
  model,
  busy,
  changed,
}: {
  model: SpeechModel;
  busy: boolean;
  changed: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const size = t('{size} MB', { size: Math.max(1, Math.round(model.bytes / 1e6)) });
  const run = async (method: 'POST' | 'DELETE') => {
    setPending(true);
    setError(null);
    try {
      await api(`speech/models/${model.id}`, {}, method);
      await changed();
    } catch (error) {
      setError(error instanceof Error ? error : new Error(t('Request failed.')));
    }
    setPending(false);
  };
  const percent = Math.floor(((model.received ?? 0) / model.bytes) * 100);
  return (
    <li>
      <h3>
        {model.name} <span className="muted">{size}</span>{' '}
        {model.installed && <span className="badge badge-approved">{t('Downloaded')}</span>}
      </h3>
      {notes[model.id] && <p>{t(notes[model.id])}</p>}
      {model.received !== null && (
        <>
          <progress
            max={100}
            value={percent}
            aria-label={t('Download of {name}', { name: model.name })}
          />
          <p>{t('Downloaded {percent}%', { percent })}</p>
        </>
      )}
      {model.error && (
        <p className="error" role="alert">
          {t(model.error)}
        </p>
      )}
      <ErrorNotice error={error} />
      <div className="button-row">
        {model.received !== null ? (
          <button className="button" disabled={pending} onClick={() => void run('DELETE')}>
            {t('Stop the download')}
          </button>
        ) : model.installed ? (
          <button
            className="text-button danger"
            disabled={pending}
            onClick={async () => {
              const text = t('Delete the files of {name} from this computer?', {
                name: model.name,
              });
              if (await ask({ text, action: t('Delete'), danger: true })) void run('DELETE');
            }}
          >
            {t('Delete the files')}
          </button>
        ) : (
          <button className="button" disabled={pending || busy} onClick={() => void run('POST')}>
            {t('Download {size}', { size })}
          </button>
        )}
      </div>
      <details>
        <summary>{t('Source and checksums')}</summary>
        <p>
          <a href={model.source} target="_blank" rel="noreferrer">
            {model.source}
          </a>
        </p>
        <p className="muted">{t('Every file is compared with its checksum before it is used.')}</p>
        <ul className="checksums">
          {model.files.map((file) => (
            <li key={file.path}>
              {file.path}
              <code>{file.hash}</code>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
