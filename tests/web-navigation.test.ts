import { describe, expect, it } from 'vitest';
import { activeLink, ariaCurrent, sections } from '../apps/web/components/shell/navigation';
import { applicationsNavigation } from '../apps/web/features/applications/navigation';
import { isRecordId } from '../apps/web/lib/record-id';
import { messages } from '../apps/web/lib/translations';

const id = '3f0c1a52-7d0e-4a53-9a0e-0d6b8f1c2a34';
describe('workspace navigation', () => {
  it.each([
    ['/today', '/today'],
    ['/applications', '/applications'],
    [`/applications/${id}`, '/applications'],
    ['/resume/profile', '/resume'],
    ['/settings/system', '/settings'],
    ['/resume-tips', undefined],
    ['/unknown', undefined],
  ])('marks the section of %s', (pathname, href) => {
    expect(activeLink(sections, pathname)?.href).toBe(href);
  });
  it('prefers a page over the list that contains it', () => {
    const active = (pathname: string) => activeLink(applicationsNavigation, pathname)?.href;
    expect(active('/applications/statistics')).toBe('/applications/statistics');
    expect(active(`/applications/${id}`)).toBe('/applications');
  });
  it('tells the current page apart from the current section', () => {
    const [today, applications] = sections;
    expect(ariaCurrent(today, applications, '/applications')).toBeUndefined();
    expect(ariaCurrent(applications, applications, '/applications')).toBe('page');
    expect(ariaCurrent(applications, applications, `/applications/${id}`)).toBe('true');
  });
  it('has every menu label in all languages', () => {
    const known = new Set(messages.map(([en]) => en));
    for (const section of sections)
      for (const { label } of [section, ...section.pages]) expect(known, label).toContain(label);
  });
  it('accepts only complete record identifiers', () => {
    expect(isRecordId(id)).toBe(true);
    for (const value of ['', 'statistics', id.slice(1), `${id}/notes`, `..%2F${id}`])
      expect(isRecordId(value), value).toBe(false);
  });
});
