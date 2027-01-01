// @vitest-environment jsdom
import { createElement as h, useEffect, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../apps/web/components/confirm';
import { LanguagePicker, LocaleProvider } from '../apps/web/components/locale';
import {
  UnsavedChangesGuard,
  useConfirmLeave,
  useUnsavedChanges,
} from '../apps/web/components/unsaved-changes';

let confirmLeave: () => Promise<boolean>;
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
    h(
      LocaleProvider,
      null,
      h(UnsavedChangesGuard),
      h(LanguagePicker),
      h(Editor, { dirty }),
      h(ConfirmDialog),
    ),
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
const router = vi.fn();
beforeEach(() => {
  // jsdom knows the element, but not how to open it.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  history.replaceState(null, '', '/resume/profile');
  navigation.currentEntry = { key: 'entry-4' };
  returnTo.mockClear();
  router.mockReset();
  vi.stubGlobal('navigation', navigation);
});
afterEach(async () => {
  if (question()) await reply(false);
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
const question = () => screen.queryByRole('alertdialog');
/** Waits for the next question and answers it. */
async function reply(yes: boolean) {
  const dialog = await screen.findByRole('alertdialog');
  await act(async () => {
    fireEvent.click(dialog.querySelector(`[data-answer="${yes ? 'yes' : 'no'}"]`)!);
  });
  expect(question()).toBeNull();
}
describe('unsaved changes protection', () => {
  it('lets everything through while nothing is edited', async () => {
    render(page(false));
    expect(click('inside')).toBe(true);
    traverse(3, '/resume');
    const unload = new Event('beforeunload', { cancelable: true });
    dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    expect(router).toHaveBeenCalledTimes(1);
    expect(await confirmLeave()).toBe(true);
    expect(question()).toBeNull();
  });
  it('asks before a link, a reload and a move from code', async () => {
    render(page(true));
    const followed = vi.fn((event: Event) => event.preventDefault());
    document.addEventListener('click', followed);
    act(() => document.getElementById('inside')!.click());
    await reply(false);
    const allowed = confirmLeave();
    await reply(false);
    expect(await allowed).toBe(false);
    const unload = new Event('beforeunload', { cancelable: true });
    dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    expect(
      followed.mock.calls.filter(([event]) => event.target instanceof HTMLAnchorElement),
    ).toEqual([]);
    act(() => document.getElementById('inside')!.click());
    await reply(true);
    expect(
      followed.mock.calls.filter(([event]) => event.target instanceof HTMLAnchorElement),
    ).toHaveLength(1);
    document.removeEventListener('click', followed);
  });
  it('does not ask for links that keep the page open', () => {
    render(page(true));
    for (const id of ['download', 'outside', 'tab']) expect(click(id), id).toBe(true);
    expect(click('inside', { ctrlKey: true })).toBe(true);
    expect(question()).toBeNull();
  });
  it.each([
    ['Back', 2],
    ['Forward', 5],
  ])('undoes a refused %s without telling the router', async (_name, index) => {
    render(page(true));
    act(() => traverse(index, '/today'));
    expect(returnTo).toHaveBeenCalledExactlyOnceWith('entry-4');
    act(() => traverse(4, '/resume/profile'));
    await reply(false);
    expect(router).not.toHaveBeenCalled();
    act(() => traverse(index, '/today'));
    await reply(false);
    expect(returnTo).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['Backs', 3, 2],
    ['Forwards', 5, 6],
  ])('returns to the editor after two quick %s', async (_name, first, second) => {
    render(page(true));
    act(() => traverse(first, '/settings'));
    act(() => traverse(second, '/today'));
    expect(returnTo.mock.calls).toEqual([['entry-4'], ['entry-4']]);
    act(() => traverse(4, '/resume/profile'));
    // One more press while the question is open changes nothing.
    act(() => traverse(first, '/settings'));
    act(() => traverse(4, '/resume/profile'));
    await reply(false);
    expect(returnTo).toHaveBeenCalledTimes(3);
    expect(router).not.toHaveBeenCalled();
  });
  it('continues Back when the owner agrees to lose the changes', async () => {
    render(page(true));
    act(() => traverse(3, '/today'));
    act(() => traverse(4, '/resume/profile'));
    await reply(true);
    expect(returnTo.mock.calls).toEqual([['entry-4'], ['entry-3']]);
    act(() => traverse(3, '/today'));
    expect(router).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });
  it('follows new history entries and ignores moves inside the same page', async () => {
    render(page(true));
    navigation.currentEntry = { key: 'entry-7' };
    navigation.dispatchEvent(
      Object.assign(new Event('currententrychange'), { navigationType: 'push' }),
    );
    act(() => traverse(6, '/resume/profile#facts'));
    expect(question()).toBeNull();
    act(() => traverse(5, '/today'));
    expect(returnTo).toHaveBeenCalledExactlyOnceWith('entry-6');
  });
  it('still goes first and asks in the new language after it was changed', async () => {
    render(page(true));
    fireEvent.change(screen.getByTestId('language-switch'), { target: { value: 'ru' } });
    act(() => traverse(3, '/today'));
    expect((await screen.findByRole('alertdialog')).textContent).toContain(
      'Есть несохранённые изменения. Уйти без сохранения?',
    );
    expect(router).not.toHaveBeenCalled();
  });
  it('stops asking after saving', () => {
    const view = render(page(true));
    view.rerender(page(false));
    expect(click('inside')).toBe(true);
    expect(question()).toBeNull();
  });
  it('guards links and reloads without the Navigation API', async () => {
    vi.stubGlobal('navigation', undefined);
    render(page(true));
    act(() => document.getElementById('inside')!.click());
    await reply(false);
  });
});
