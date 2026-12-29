'use client';
import Link from 'next/link';
import { useLocale } from './locale';
import { PageTitle } from './page-header';

export function NotFound({
  title,
  children,
  href,
  action,
}: {
  title: string;
  children: React.ReactNode;
  href: string;
  action: string;
}) {
  return (
    <section className="panel not-found">
      <PageTitle title={title} />
      <h1>{title}</h1>
      <p className="muted">{children}</p>
      <Link className="button primary" href={href}>
        {action}
      </Link>
    </section>
  );
}
export function PageNotFound() {
  const { t } = useLocale();
  return (
    <NotFound title={t('Page not found')} href="/today" action={t('Go to Today')}>
      {t('Check the address or choose a section from the menu.')}
    </NotFound>
  );
}
