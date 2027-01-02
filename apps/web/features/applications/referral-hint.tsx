'use client';
import { useState } from 'react';
import { api, type Application } from '../../lib/api';
import { useAction } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';

const messages = {
  en: (role: string, company: string) =>
    `Hi! I see that ${company} is looking for a ${role}, and the role fits my experience well. Could you tell me a little about the team, and would you be ready to recommend me? I can send a short summary and my resume, so it takes you a minute.`,
  ru: (role: string, company: string) =>
    `Привет! Вижу, что ${company} ищет человека на роль «${role}», и она хорошо совпадает с моим опытом. Расскажешь в двух словах о команде? И сможешь ли меня порекомендовать? Пришлю короткое описание и резюме, чтобы это заняло минуту.`,
};
/** A recommendation works far more often than an answer to an advertisement. */
export function ReferralHint({ application: a }: { application: Application }) {
  const { t, locale } = useLocale();
  const { error, run } = useAction();
  const [notice, setNotice] = useState('');
  if (['referral', 'recruiter'].includes(a.channel ?? '')) return null;
  const { title, company } = a.vacancySnapshot;
  const text = messages[locale](title, company);
  const planned = a.actions.some((action) => action.title.includes(company) && !action.completedAt);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Message copied');
    } catch {
      setNotice('Select the text and copy it manually.');
    }
  };
  const remember = () =>
    run(() =>
      api(`applications/${a.id}/actions`, {
        title: t('Ask someone at {company} for a recommendation', { company }).slice(0, 300),
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      }),
    );
  return (
    <details className="panel referral-hint">
      <summary>{t('Do you know anyone at {company}?', { company })}</summary>
      <p>
        {t(
          'Recommended people are hired much more often than those who answer an advertisement. Ask a former colleague before you apply, and note the way in the details.',
        )}
      </p>
      <p className="description">{text}</p>
      <ErrorNotice error={error} />
      <div className="button-row">
        <button type="button" className="button" onClick={() => void copy()}>
          {t('Copy the message')}
        </button>
        {!planned && (
          <button type="button" className="button" onClick={() => void remember()}>
            {t('Remind me tomorrow')}
          </button>
        )}
      </div>
      {notice && <p role="status">{t(notice)}</p>}
    </details>
  );
}
