import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

/** Where the demo stands. It stays in this tab, so a reload does not lose the place. */
export interface Show {
  started: number;
  step: number;
  places: Record<string, string>;
}
const key = 'jobhunt-demo';
export function readShow(): Show | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as Show | null;
  } catch {
    return null;
  }
}
export function saveShow(show: Show | null) {
  const before = readShow();
  if (show) sessionStorage.setItem(key, JSON.stringify(show));
  else sessionStorage.removeItem(key);
  // The player follows its own steps. It only has to hear about a start and an end.
  if (before?.started !== show?.started) dispatchEvent(new Event('jobhunt:demo'));
}
export async function startDemo() {
  await api('demo/start', {});
  saveShow({ started: Date.now(), step: 0, places: {} });
}
export function useDemoExit() {
  const client = useQueryClient();
  return async () => {
    saveShow(null);
    await api('demo/stop', {});
    client.clear();
    // Nothing of the invented data may stay on the screen.
    location.assign('/today');
  };
}
