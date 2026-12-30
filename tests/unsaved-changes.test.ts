// @vitest-environment jsdom
import { createElement as h, useEffect, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguagePicker, LocaleProvider } from '../apps/web/components/locale';
import {
  UnsavedChangesGuard,
  useConfirmLeave,
  useUnsavedChanges,
} from '../apps/web/components/unsaved-changes';

let confirmLeave: () => boolean;
function Editor({ dirty }: { dirty: boolean }) {
  useUnsavedChanges(dirty);
  confirmLeave = useConfirmLeave();
  return null;
}
// The Next.js router adds its listener in an effect of a parent component.
function Router({ children }: { children?: ReactNode }) {
  useEffect(() => {
    addEventListener('popstate', router);
    return () => removeEventListener('popstate', router);
  }, []);
  return children;
}
function page(dirty: boolean) {
  return h(
    Router,
    null,
    h(LocaleProvider, null, h(UnsavedChangesGuard), h(LanguagePicker), h(Editor, { dirty })),
    h('a', { href: '/today', id: 'inside' }, 'Today'),
    h('a', { href: '/api/v1/export/csv', id: 'download', download: true }, 'Export'),
    h('a', { href: 'https://example.com/', id: 'outside' }, 'Example'),
    h('a', { href: '/today', id: 'tab', target: '_blank' }, 'New tab'),
  );
}
const returnTo = vi.fn<(key: string) => object>(() => {
  const cancelled = Promise.reject(new DOMException('Cancelled by a newer move', 'AbortError'));
  return { committed: cancelled, finished: cancelled };
});
const navigation = Object.assign(new EventTarget(), {
  currentEntry: { key: 'entry-4' },
  traverseTo: returnTo,
});
const answer = vi.fn<() => boolean>();
const router = vi.fn();
beforeEach(() => {
  history.replaceState(null, '', '/resume/profile');
  navigation.currentEntry = { key: 'entry-4' };
  answer.mockReset();
  returnTo.mockClear();
  router.mockReset();
  vi.stubGlobal('navigation', navigation);
  vi.stubGlobal('confirm', answer);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function click(id: string, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  // jsdom cannot open pages, so the browser's own reaction is switched off after the guard.
  const stop = vi.fn((late: Event) => late.preventDefault());
  document.addEventListener('click', stop, { once: true });
  document.getElementById(id)!.dispatchEvent(event);
  document.removeEventListener('click', stop);
  return stop.mock.calls.length > 0;
}
function traverse(index: number, address: string) {
  navigation.currentEntry = { key: `entry-${index}` };
  history.replaceState(null, '', address);
  dispatchEvent(new PopStateEvent('popstate'));
}
describe('unsaved changes protection', () => {
  it('lets everything through while nothing is edited', () => {
    render(page(false));
    expect(click('inside')).toBe(true);
    traverse(3, '/resume');
    const unload = new Event('beforeunload', { cancelable: true });
    dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    expect(router).toHaveBeenCalledTimes(1);
    expect(confirmLeave()).toBe(true);
    expect(answer).not.toHaveBeenCalled();
  });
  it('asks before a link, a reload and a move from code', () => {
    render(page(true));
    answer.mockReturnValue(false);
    expect(click('inside')).toBe(false);
    expect(confirmLeave()).toBe(false);
    const unload = new Event('beforeunload', { cancelable: true });
    dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    answer.mockReturnValue(true);
    expect(click('inside')).toBe(true);
    expect(answer).toHaveBeenCalledTimes(3);
  });
  it('does not ask for links that keep the page open', () => {
    render(page(true));
    for (const id of ['download', 'outside', 'tab']) expect(click(id), id).toBe(true);
    expect(click('inside', { ctrlKey: true })).toBe(true);
    expect(answer).not.toHaveBeenCalled();
  });
  it.each([
    ['Back', 2],
    ['Forward', 5],
  ])('undoes a refused %s without telling the router', (_name, index) => {
    render(page(true));
    answer.mockReturnValue(false);
    traverse(index, '/today');
    expect(returnTo).toHaveBeenCalledExactlyOnceWith('entry-4');
    traverse(4, '/resume/profile');
    expect(answer).toHaveBeenCalledTimes(1);
    expect(router).not.toHaveBeenCalled();
    traverse(index, '/today');
    expect(answer).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['Backs', 3, 2],
    ['Forwards', 5, 6],
  ])('returns to the editor after two quick %s', (_name, first, second) => {
    render(page(true));
    answer.mockReturnValue(false);
    traverse(first, '/settings');
    traverse(second, '/today');
    expect(returnTo.mock.calls).toEqual([['entry-4'], ['entry-4']]);
    traverse(4, '/resume/profile');
    expect(returnTo).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(router).not.toHaveBeenCalled();
    traverse(first, '/settings');
    expect(answer).toHaveBeenCalledTimes(2);
  });
  it('continues Back when the owner agrees to lose the changes', () => {
    render(page(true));
    answer.mockReturnValue(true);
    traverse(3, '/today');
    expect(router).toHaveBeenCalledTimes(1);
    expect(returnTo).not.toHaveBeenCalled();
  });
  it('follows new history entries and ignores moves inside the same page', () => {
    render(page(true));
    navigation.currentEntry = { key: 'entry-7' };
    navigation.dispatchEvent(
      Object.assign(new Event('currententrychange'), { navigationType: 'push' }),
    );
    traverse(6, '/resume/profile#facts');
    expect(answer).not.toHaveBeenCalled();
    answer.mockReturnValue(false);
    traverse(5, '/today');
    expect(returnTo).toHaveBeenCalledExactlyOnceWith('entry-6');
  });
  it('still goes first and asks in the new language after it was changed', () => {
    render(page(true));
    fireEvent.change(screen.getByTestId('language-switch'), { target: { value: 'uk' } });
    answer.mockReturnValue(false);
    traverse(3, '/today');
    expect(answer).toHaveBeenCalledWith('Є незбережені зміни. Піти без збереження?');
    expect(router).not.toHaveBeenCalled();
  });
  it('stops asking after saving', () => {
    const view = render(page(true));
    view.rerender(page(false));
    expect(click('inside')).toBe(true);
    expect(answer).not.toHaveBeenCalled();
  });
});

it('restores cancelled history changes without the Navigation API and preserves router state', () => {
  vi.stubGlobal('navigation', undefined);
  const go = vi.spyOn(history, 'go').mockImplementation(() => {});
  const replace = history.replaceState.bind(history);
  history.replaceState({ router: 'a' }, '', '/today');
  render(page(true));
  const older = history.state;
  history.pushState({ router: 'b' }, '', '/resume/profile');
  const editor = history.state;
  history.pushState({ router: 'c' }, '', '/settings');
  const newer = history.state;
  expect(newer.router).toBe('c');
  const move = (state: object) => {
    replace(
      state,
      '',
      state === older ? '/today' : state === newer ? '/settings' : '/resume/profile',
    );
    dispatchEvent(new PopStateEvent('popstate', { state }));
  };
  answer.mockReturnValue(true);
  move(editor);
  router.mockClear();
  answer.mockReturnValue(false);
  move(older);
  expect(go).toHaveBeenLastCalledWith(1);
  move(editor);
  move(newer);
  expect(go).toHaveBeenLastCalledWith(-1);
  move(editor);
  expect(router).not.toHaveBeenCalled();
});
