/** Works with the real pages like a person does: finds a field or a button by its name and uses it. */
export interface Stage {
  go(path: string): Promise<void>;
  /** Rings an element so that the viewer looks at it. */
  show(find: Find): Promise<void>;
  click(find: Find): Promise<void>;
  type(label: string, text: string): Promise<void>;
  choose(label: string, option: string | number): Promise<void>;
  tick(label: string): Promise<void>;
  /** Waits until the page shows the element. */
  wait(find: Find, seconds?: number): Promise<HTMLElement>;
  rest(milliseconds: number): Promise<void>;
  has(find: Find): boolean;
}
export type Find = () => HTMLElement | null | undefined;

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
/** While a dialog is open, the rest of the page cannot be used. */
export const surface = () =>
  [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1) ?? document.body;
const visible = (element: HTMLElement) =>
  element.checkVisibility() && !element.closest('[data-demo]');
function all(selector: string) {
  return [...surface().querySelectorAll<HTMLElement>(selector)].filter(visible);
}
const named = (selector: string, name: string, part: boolean) => {
  const names = (element: HTMLElement) => [
    clean(element.getAttribute('aria-label')),
    clean(element.textContent),
  ];
  const found = all(selector);
  return (
    found.find((element) => names(element).includes(name)) ??
    (part ? found.find((element) => names(element).some((text) => text.includes(name))) : undefined)
  );
};
export const button =
  (name: string, part = false): Find =>
  () =>
    named('button, a, summary', name, part);
export const heading =
  (name: string): Find =>
  () =>
    named('h1, h2, h3, h4, legend', name, true);
export const text =
  (name: string): Find =>
  () =>
    named('p, li, span, strong, td, h2, h3', name, true);
export const element =
  (selector: string, index = 0): Find =>
  () =>
    all(selector).at(index);
/** A label can get an addition, for example that AI suggested the value. */
export const field =
  (label: string): Find =>
  () => {
    const labels = all('label') as HTMLLabelElement[];
    const found =
      labels.find((item) => clean(item.textContent) === label) ??
      labels.find((item) => clean(item.textContent).startsWith(label));
    return (found?.control ??
      named('input, textarea, select', label, false) ??
      null) as HTMLElement | null;
  };

function setValue(target: HTMLElement, value: string) {
  const prototype = Object.getPrototypeOf(target) as object;
  // React replaces the setter of the element, so the one of the browser is called directly.
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(target, value);
  target.dispatchEvent(new Event(target.matches('select') ? 'change' : 'input', { bubbles: true }));
}

interface Direction {
  signal: AbortSignal;
  /** Resolves at once, or when the viewer continues after a pause. */
  playing: () => Promise<void>;
  /** 1 is the usual calm speed. */
  pace: () => number;
  open: (path: string) => void;
  ring: (target: HTMLElement | null, press?: boolean) => void;
}
export class Stopped extends Error {}
export function createStage({ signal, playing, pace, open, ring }: Direction): Stage {
  const check = () => {
    if (signal.aborted) throw new Stopped();
  };
  const sleep = (milliseconds: number) =>
    new Promise<void>((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        reject(new Stopped());
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', stop);
        resolve();
      }, milliseconds);
      signal.addEventListener('abort', stop, { once: true });
    });
  const rest = async (milliseconds: number) => {
    check();
    await sleep(milliseconds * pace());
    await playing();
    check();
  };
  const wait = async (find: Find, seconds = 20) => {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      check();
      const target = find();
      if (target && !target.matches(':disabled')) return target;
      if (Date.now() > end) throw new Error('The demo did not find the next place on the page.');
      await sleep(150);
    }
  };
  const look = async (find: Find) => {
    const target = await wait(find);
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await sleep(450);
    ring(target);
    await rest(900);
    // The page can replace the element while the viewer looks at it.
    return find() ?? target;
  };
  return {
    rest,
    wait,
    has: (find) => !!find(),
    show: async (find) => void (await look(find)),
    async go(path) {
      ring(null);
      open(path);
      const { pathname } = new URL(path, location.href);
      await wait(() => (location.pathname === pathname ? document.body : null));
      await sleep(300);
      // Lists and forms appear after their loading note.
      await wait(() =>
        all('main [role="status"]').some((note) => clean(note.textContent).endsWith('…'))
          ? null
          : document.body,
      );
      await rest(500);
    },
    async click(find) {
      const target = await look(find);
      ring(target, true);
      await rest(250);
      target.click();
      await sleep(350);
      // The demo works with invented data, so its own questions are answered with yes.
      const yes = document.querySelector<HTMLElement>('[data-answer="yes"]');
      if (yes) {
        ring(yes, true);
        await rest(900);
        yes.click();
        await sleep(350);
      }
      ring(null);
      await rest(300);
    },
    async type(label, value) {
      const target = await look(field(label));
      const steps = Math.min(value.length, 60);
      for (let step = 1; step <= steps; step++) {
        setValue(target, value.slice(0, Math.ceil((value.length * step) / steps)));
        await rest(35);
      }
      await rest(400);
    },
    async choose(label, option) {
      const target = (await look(field(label))) as HTMLSelectElement;
      const found =
        typeof option === 'number'
          ? target.options[option]
          : [...target.options].find(
              (item) => item.value === option || clean(item.textContent).includes(option),
            );
      if (!found) throw new Error('The demo did not find the next place on the page.');
      setValue(target, found.value);
      await rest(500);
    },
    async tick(label) {
      const target = (await look(field(label))) as HTMLInputElement;
      if (!target.checked) target.click();
      await rest(500);
    },
  };
}
