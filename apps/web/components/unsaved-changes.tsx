'use client';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ask } from './confirm';
import { translate } from '../lib/translations';
import { useLocale } from './locale';

// TypeScript does not describe the browser's Navigation API yet.
interface BrowserNavigation extends EventTarget {
  currentEntry: { key: string } | null;
  traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
}
const editors = new Set<symbol>();
const currentPage = () => location.pathname + location.search;

/** Asks before the owner leaves the page while `dirty` is true. */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const editor = Symbol();
    editors.add(editor);
    return () => {
      editors.delete(editor);
    };
  }, [dirty]);
}
/** Links and browser buttons are covered by the guard. Wait for this before leaving from code. */
export function useConfirmLeave() {
  const { locale } = useLocale();
  return useCallback(
    async () =>
      !editors.size ||
      ask({
        text: translate(locale, 'You have unsaved changes. Leave without saving?'),
        action: translate(locale, 'Leave without saving'),
        danger: true,
      }),
    [locale],
  );
}
/**
 * Mounted once in the root layout. Next.js has no way to stop a navigation, so the guard has to
 * hear about Back and Forward before the router does. Browsers call these listeners in the order
 * they were added: layout effects run before the router adds its own, and must not run again.
 */
export function UnsavedChangesGuard() {
  const confirmLeave = useConfirmLeave();
  const question = useRef(confirmLeave);
  useLayoutEffect(() => {
    question.current = confirmLeave;
  }, [confirmLeave]);
  useLayoutEffect(() => {
    let allowed: Element | null = null;
    const unload = (event: BeforeUnloadEvent) => {
      if (editors.size) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      if (!editors.size || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest('a');
      if (
        !link ||
        !link.href ||
        link === allowed ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self') ||
        link.origin !== location.origin ||
        link.pathname + link.search === currentPage()
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      void question.current().then((leave) => {
        if (!leave) return;
        allowed = link;
        link.click();
        allowed = null;
      });
    };
    addEventListener('beforeunload', unload);
    addEventListener('click', click, true);
    const stopWatching = watchHistory(() => question.current());
    return () => {
      removeEventListener('beforeunload', unload);
      removeEventListener('click', click, true);
      stopWatching();
    };
  }, []);
  return null;
}
/**
 * Back and Forward change the address first, so the move is undone by moving back at once. The
 * owner answers on the page with the changes, and the move is repeated after "yes".
 */
function watchHistory(confirmLeave: () => Promise<boolean>) {
  const { navigation } = window as unknown as { navigation?: BrowserNavigation };
  if (!navigation) return () => {};
  const read = () => ({ key: navigation.currentEntry?.key ?? '', page: currentPage() });
  let shown = read();
  let returning = false;
  let asking = false;
  let agreed = '';
  const change = (event: Event) => {
    if ((event as Event & { navigationType: string | null }).navigationType !== 'traverse')
      shown = read();
  };
  // Names the entry instead of counting steps, so it is right whatever other moves are under way.
  const go = (key: string) => {
    const { committed, finished } = navigation.traverseTo(key);
    // A newer move cancels this one and is answered by the next event.
    committed.catch(() => {});
    finished.catch(() => {});
  };
  const traverse = (event: PopStateEvent) => {
    const target = read();
    if (returning) {
      event.stopImmediatePropagation();
      if (target.key === shown.key) returning = false;
      else go(shown.key);
      return;
    }
    if (
      !editors.size ||
      target.key === agreed ||
      target.page === shown.page ||
      target.key === shown.key
    ) {
      shown = target;
      if (target.key === agreed) agreed = '';
      return;
    }
    returning = true;
    event.stopImmediatePropagation();
    go(shown.key);
    if (asking) return;
    asking = true;
    void confirmLeave().then((leave) => {
      asking = false;
      if (!leave) return;
      returning = false;
      agreed = target.key;
      go(target.key);
    });
  };
  navigation.addEventListener('currententrychange', change);
  addEventListener('popstate', traverse);
  return () => {
    navigation.removeEventListener('currententrychange', change);
    removeEventListener('popstate', traverse);
  };
}
