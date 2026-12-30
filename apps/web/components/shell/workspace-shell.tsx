'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { focusManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, CirclePlay, LogOut } from 'lucide-react';
import { api, type Overview } from '../../lib/api';
import { LanguagePicker, useLocale } from '../locale';
import { appName } from '../page-header';
import { QuickEntry } from '../../features/applications/quick-entry';
import { DemoPlayer } from '../../features/demo/demo-player';
import { useDemoExit } from '../../features/demo/show';
import { ErrorNotice } from '../ui';
import { activeLink, ariaCurrent, sections } from './navigation';
import { Connecting, SignIn, SignInAgain } from './sign-in';
import { useSignOut } from './use-sign-out';
import './shell.css';

/** `expired`: the session ended by itself while the workspace was open. */
interface Access {
  authenticated: boolean;
  /** The demo is open: every page shows invented data. */
  demo?: boolean;
  expired?: boolean;
}
/** `focused`: a screen with its own browser permissions, shown without the navigation. */
export function WorkspaceShell({
  children,
  focused = false,
}: {
  children: React.ReactNode;
  focused?: boolean;
}) {
  const client = useQueryClient();
  const auth = useQuery({
    queryKey: ['auth'],
    queryFn: async (): Promise<Access> => {
      const { authenticated, demo } = await api<Access>('auth/me');
      const before = client.getQueryData<Access>(['auth']);
      return { authenticated, demo, expired: !authenticated && isOpen(before) };
    },
  });
  const expired = !!auth.data?.expired;
  useEffect(() => {
    const expire = () => {
      void client.cancelQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
      client.setQueryData<Access>(['auth'], (access) =>
        isOpen(access) ? { authenticated: false, expired: true } : access,
      );
    };
    addEventListener('jobhunt:session-expired', expire);
    return () => removeEventListener('jobhunt:session-expired', expire);
  }, [client]);
  useEffect(() => {
    if (!expired) return;
    // Pages behind the sign-in stop asking the API for updates.
    focusManager.setFocused(false);
    return () => focusManager.setFocused(undefined);
  }, [expired]);
  if (auth.isPending) return <Connecting />;
  if (!isOpen(auth.data)) return <SignIn error={auth.error} />;
  return (
    <>
      {focused ? (
        <Focused>{children}</Focused>
      ) : (
        <SignedIn demo={!!auth.data?.demo}>{children}</SignedIn>
      )}
      {expired && <SignInAgain error={auth.error} />}
    </>
  );
}
const isOpen = (access?: Access) => !!access && (access.authenticated || !!access.expired);
function SignedIn({ children, demo }: { children: React.ReactNode; demo: boolean }) {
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
        <Link
          className="nav-item demo-link"
          href="/demo"
          aria-current={pathname === '/demo' ? 'page' : undefined}
        >
          <CirclePlay size={18} aria-hidden="true" />
          <span>{t('Demo')}</span>
        </Link>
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
          {demo && <DemoBanner />}
          {children}
        </main>
      </div>
      {demo && <DemoPlayer />}
    </div>
  );
}
function DemoBanner() {
  const { t } = useLocale();
  const exit = useDemoExit();
  return (
    <div className="demo-banner">
      <span>{t('Demo: all data here is invented.')}</span>
      <button className="text-button" onClick={() => void exit()}>
        {t('Leave the demo')}
      </button>
    </div>
  );
}
/**
 * The browser keeps the permissions of a page until another page is really loaded, so every link
 * here loads its page anew instead of replacing the content.
 */
function Focused({ children }: { children: React.ReactNode }) {
  const load = (event: React.MouseEvent) => {
    const link = (event.target as Element).closest('a');
    if (!link || link.origin !== location.origin || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    location.assign(link.href);
  };
  return (
    <div className="focused-shell" onClickCapture={load}>
      <div className="focused-bar">
        <a className="brand" href="/preparation">
          <Brand />
        </a>
        <LanguagePicker />
      </div>
      <main className="content">{children}</main>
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
