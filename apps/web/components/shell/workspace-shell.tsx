'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, LogOut } from 'lucide-react';
import { api, type Overview } from '../../lib/api';
import { LanguagePicker, useLocale } from '../locale';
import { appName } from '../page-header';
import { QuickEntry } from '../../features/applications/quick-entry';
import { ErrorNotice } from '../ui';
import { activeLink, ariaCurrent, sections } from './navigation';
import { Connecting, SignIn } from './sign-in';
import { useSignOut } from './use-sign-out';
import './shell.css';

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  useEffect(() => {
    const expired = () => {
      void client.cancelQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
      client.setQueryData(['auth'], { authenticated: false });
    };
    addEventListener('jobhunt:session-expired', expired);
    return () => removeEventListener('jobhunt:session-expired', expired);
  }, [client]);
  const auth = useQuery({
    queryKey: ['auth'],
    queryFn: () => api<{ authenticated: boolean }>('auth/me'),
  });
  if (auth.isPending) return <Connecting />;
  if (!auth.data?.authenticated) return <SignIn error={auth.error} />;
  return <SignedIn>{children}</SignedIn>;
}
function SignedIn({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const pathname = usePathname();
  const main = useRef<HTMLElement>(null);
  const { error, signOut } = useSignOut();
  const section = activeLink(sections, pathname);
  const page = section && activeLink<(typeof section.pages)[number]>(section.pages, pathname);
  return (
    <div className="app-shell">
      <button className="skip-link button" onClick={() => main.current?.focus()}>
        {t('Skip to content')}
      </button>
      <aside className="sidebar">
        <Link className="brand" href="/today">
          <Brand />
        </Link>
        <nav className="main-nav" aria-label={t('Sections')}>
          {sections.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="nav-item"
              aria-current={ariaCurrent(item, section, pathname)}
            >
              <item.icon size={19} aria-hidden="true" />
              <span>{t(item.label)}</span>
              {item.href === '/applications' && <ApplicationCount />}
            </Link>
          ))}
        </nav>
        <button className="nav-item sign-out" onClick={signOut}>
          <LogOut size={18} aria-hidden="true" />
          <span>{t('Sign out')}</span>
        </button>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <Link className="brand topbar-brand" href="/today">
            <Brand />
          </Link>
          {!!section?.pages.length && (
            <nav className="section-nav" aria-label={t(section.label)}>
              {section.pages.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={ariaCurrent(item, page, pathname)}
                >
                  {t(item.label)}
                </Link>
              ))}
            </nav>
          )}
          <QuickEntry />
          <LanguagePicker />
        </div>
        <main className="content" ref={main} tabIndex={-1}>
          <ErrorNotice error={error} />
          {children}
        </main>
      </div>
    </div>
  );
}
function Brand() {
  return (
    <>
      <span className="brand-mark">
        <BriefcaseBusiness size={20} aria-hidden="true" />
      </span>
      <span>{appName}</span>
    </>
  );
}
function ApplicationCount() {
  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: () => api<Overview>('overview'),
  });
  if (!overview.data) return null;
  return (
    <span className="nav-count" aria-hidden="true">
      {overview.data.groups.reduce((sum, group) => sum + group._count._all, 0)}
    </span>
  );
}
