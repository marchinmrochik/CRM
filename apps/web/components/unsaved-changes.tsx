'use client';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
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
/** Links and browser buttons are covered by the guard. Call this before leaving from code. */
export function useConfirmLeave() {
  const { locale } = useLocale();
  return useCallback(
    () =>
      !editors.size ||
      confirm(translate(locale, 'You have unsaved changes. Leave without saving?')),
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
  const ask = useRef(confirmLeave);
  useLayoutEffect(() => {
    ask.current = confirmLeave;
  }, [confirmLeave]);
  useLayoutEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (editors.size) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      if (!editors.size || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest('a');
      if (
        !link ||
        !link.href ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self') ||
        link.origin !== location.origin ||
        link.pathname + link.search === currentPage()
      )
        return;
      if (!ask.current()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    addEventListener('beforeunload', unload);
    addEventListener('click', click, true);
    const stopWatching = watchHistory(() => ask.current());
    return () => {
      removeEventListener('beforeunload', unload);
      removeEventListener('click', click, true);
      stopWatching();
    };
  }, []);
  return null;
}
/** Back and Forward change the address first, so a refused move is undone by moving back. */
function watchHistory(confirmLeave: () => boolean) {
  const { navigation } = window as unknown as { navigation?: BrowserNavigation };
  if (!navigation) return watchLegacyHistory(confirmLeave);
  const read = () => ({ key: navigation.currentEntry?.key ?? '', page: currentPage() });
  let shown = read();
  let returning = false;
  const change = (event: Event) => {
    if ((event as Event & { navigationType: string | null }).navigationType !== 'traverse')
      shown = read();
  };
  // Names the entry instead of counting steps, so it is right whatever other moves are under way.
  const goBack = () => {
    const { committed, finished } = navigation.traverseTo(shown.key);
    // A newer move cancels this one and is answered by the next event.
    committed.catch(() => {});
    finished.catch(() => {});
  };
  const traverse = (event: PopStateEvent) => {
    const target = read();
    if (returning) {
      event.stopImmediatePropagation();
      if (target.key === shown.key) returning = false;
      else goBack();
    } else if (target.page === shown.page || target.key === shown.key || confirmLeave()) {
      shown = target;
    } else {
      returning = true;
      event.stopImmediatePropagation();
      goBack();
    }
  };
  navigation.addEventListener('currententrychange', change);
  addEventListener('popstate', traverse);
  return () => {
    navigation.removeEventListener('currententrychange', change);
    removeEventListener('popstate', traverse);
  };
}

// Store the position alongside Next's state for same-document history traversal.
function watchLegacyHistory(confirmLeave: () => boolean) {
  const push = history.pushState;
  const replace = history.replaceState;
  const marker = '__jobhuntPosition';
  let index: number = history.state?.[marker] ?? 0;
  let page = currentPage();
  let returning = false;
  const stamp = (data: unknown, position: number) => ({
    ...(data && typeof data === 'object' ? data : {}),
    [marker]: position,
  });
  replace.call(history, stamp(history.state, index), '');
  const pushEntry: History['pushState'] = (data, title, url) => {
    push.call(history, stamp(data, index + 1), title, url);
    index++;
    page = currentPage();
  };
  const replaceEntry: History['replaceState'] = (data, title, url) => {
    replace.call(history, stamp(data, index), title, url);
    page = currentPage();
  };
  history.pushState = pushEntry;
  history.replaceState = replaceEntry;
  const traverse = (event: PopStateEvent) => {
    if (returning) {
      returning = false;
      event.stopImmediatePropagation();
      return;
    }
    const next = currentPage();
    const position = event.state?.[marker] ?? index - 1;
    if (page !== next && !confirmLeave()) {
      event.stopImmediatePropagation();
      returning = true;
      history.go(index - position || 1);
      return;
    }
    index = position;
    page = next;
  };
  addEventListener('popstate', traverse);
  return () => {
    removeEventListener('popstate', traverse);
    if (history.pushState === pushEntry) history.pushState = push;
    if (history.replaceState === replaceEntry) history.replaceState = replace;
  };
}
