'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocale } from './locale';

interface Question {
  text: string;
  /** What the button does, for example "Delete". */
  action: string;
  /** The result cannot be undone. Enter must not confirm it by accident. */
  danger?: boolean;
  answer: (yes: boolean) => void;
}
let current: Question | null = null;
const listeners = new Set<() => void>();
function show(question: Question | null) {
  current = question;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Asks inside the app instead of a browser alert. A new question closes the previous one with "no". */
export function ask(question: Omit<Question, 'answer'>) {
  current?.answer(false);
  return new Promise<boolean>((resolve) => {
    const entry: Question = {
      ...question,
      answer: (yes) => {
        if (current === entry) show(null);
        resolve(yes);
      },
    };
    show(entry);
  });
}
/** Mounted once in the root layout. */
export function ConfirmDialog() {
  const question = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return question && <Ask key={question.text} question={question} />;
}
function Ask({ question: { text, action, danger, answer } }: { question: Question }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    (danger ? no : yes).current?.focus();
  }, [danger]);
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="confirm-text"
      className="modal confirm"
      onCancel={(event) => {
        event.preventDefault();
        answer(false);
      }}
    >
      <p id="confirm-text">{text}</p>
      <div className="button-row">
        <button
          ref={no}
          type="button"
          className="button"
          data-answer="no"
          onClick={() => answer(false)}
        >
          {t('Cancel')}
        </button>
        <button
          ref={yes}
          type="button"
          className={'button ' + (danger ? 'danger' : 'primary')}
          data-answer="yes"
          onClick={() => answer(true)}
        >
          {action}
        </button>
      </div>
    </dialog>
  );
}
