'use client';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import { useAction } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Dialog, ErrorNotice } from '../../components/ui';
import { applicationHref } from '../applications/links';

const replies = [
  {
    status: 'responded',
    title: 'They wrote back',
    text: 'The conversation goes on, there is no interview yet.',
  },
  {
    status: 'interview',
    title: 'They invited me to an interview',
    text: 'Next you set the date, and preparation opens.',
  },
  {
    status: 'rejected',
    title: 'They refused',
    text: 'The application is closed and stays in statistics.',
  },
];
export function ReplyDialog({
  application: { id, revision, title },
  onClose,
}: {
  application: { id: string; revision: number; title: string };
  onClose: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { error, run } = useAction();
  return (
    <Dialog title={t('What did they answer?')} onClose={onClose}>
      <p className="muted">{title}</p>
      <ErrorNotice error={error} />
      {replies.map(({ status, title, text }) => (
        <button
          key={status}
          type="button"
          className="choice"
          onClick={() =>
            void run(async () => {
              await api(`applications/${id}/transition`, { revision, status });
              onClose();
              if (status === 'interview') router.push(applicationHref(id, 'interviews'));
            })
          }
        >
          <strong>{t(title)}</strong>
          <span className="muted">{t(text)}</span>
        </button>
      ))}
    </Dialog>
  );
}
