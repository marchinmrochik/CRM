import { BriefcaseBusiness, CalendarCheck, FileText, GraduationCap, Settings } from 'lucide-react';
import { applicationsNavigation } from '../../features/applications/navigation';
import { preparationNavigation } from '../../features/preparation/navigation';
import { resumeNavigation } from '../../features/resume/navigation';
import { settingsNavigation } from '../../features/settings/navigation';

export interface PageLink {
  href: string;
  label: string;
}
export const sections = [
  { href: '/today', label: 'Today', icon: CalendarCheck, pages: [] },
  {
    href: '/applications',
    label: 'Applications',
    icon: BriefcaseBusiness,
    pages: applicationsNavigation,
  },
  { href: '/resume', label: 'Resume', icon: FileText, pages: resumeNavigation },
  { href: '/preparation', label: 'Preparation', icon: GraduationCap, pages: preparationNavigation },
  { href: '/settings', label: 'Settings', icon: Settings, pages: settingsNavigation },
];
/** The most specific link that contains the address: an opened record belongs to its list. */
export function activeLink<T extends PageLink>(links: T[], pathname: string): T | undefined {
  return links
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
/** Screen readers hear "current page" for the page itself and "current" inside it. */
export const ariaCurrent = (link: PageLink, active: PageLink | undefined, pathname: string) =>
  link !== active ? undefined : pathname === link.href ? 'page' : 'true';
