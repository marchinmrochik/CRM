'use client';
import { channels } from '../../lib/api';
import { useLocale } from '../../components/locale';

const titles: Record<string, string> = {
  job_site: 'Job site',
  company_site: 'Site of the company',
  recruiter: 'A recruiter wrote to me',
  referral: 'Recommended by someone there',
  direct: 'I wrote to a person there',
  other: 'Another way',
};
export const channelTitle = (channel?: string | null) => titles[channel ?? ''] ?? 'Not noted';

export function ChannelSelect(props: React.ComponentProps<'select'>) {
  const { t } = useLocale();
  return (
    <select {...props}>
      <option value="">{t('Not noted')}</option>
      {channels.map((channel) => (
        <option key={channel} value={channel}>
          {t(titles[channel])}
        </option>
      ))}
    </select>
  );
}
