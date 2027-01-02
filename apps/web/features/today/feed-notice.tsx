'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useLocale } from '../../components/locale';

export function FeedNotice() {
  const { t } = useLocale();
  const { data } = useQuery({
    queryKey: ['feed', 'count'],
    queryFn: () => api<{ count: number }>('feed/count'),
  });
  return data?.count ? (
    <p className="info-banner">
      <Link href="/applications/feed">
        {t('New vacancies to look through: {count}', { count: data.count })}
      </Link>
    </p>
  ) : null;
}
