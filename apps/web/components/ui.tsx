'use client';
import {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import Link from 'next/link';
import { X, AlertCircle } from 'lucide-react';
import { ApiError } from '../lib/api';
import { useUnsavedChanges } from './unsaved-changes';
import { useLocale } from './locale';

export function Badge({ value }: { value: string }) {
  const { label } = useLocale();
  return <span className={`badge badge-${value}`}>{label(value)}</span>;
}
export function ErrorNotice({ error }: { error: Error | null }) {
  const { t } = useLocale();
  return error ? (
    <div className="error" role="alert">
      <AlertCircle size={18} />
      <div>
        {t(
          error instanceof TypeError
            ? 'Cannot reach the API. Check System activity and retry.'
            : error.message,
        )}
        {error instanceof ApiError &&
          error.fields?.map((field, index) => (
            <small key={index}>
              {t('Invalid value: {field}', {
                field: t(
                  (
                    {
                      name: 'Company name',
                      title: 'Role title',
                      website: 'Website (optional, HTTPS)',
                      description: 'Full job description',
                      submittedAt: 'Submission date (for Applied)',
                      timezone: 'Timezone',
                      dueAt: 'Due date',
                      content: 'Note',
                      headline: 'Professional headline',
                      email: 'Email',
                      phone: 'Phone',
                      facts: 'Profile facts',
                      blocks: 'Resume content',
                      text: 'Resume wording',
                      quote: 'Exact vacancy quote',
                      kind: 'Fact category',
                      state: 'Evidence status',
                      factIds: 'Evidence facts',
                      factId: 'Approved source fact',
                      approved: 'I confirm this fact is accurate',
                      wordings: 'Question text',
                      keyPoints: 'Key points of a good answer, one per line',
                      sourceUrl: 'Source link (optional)',
                      targetDate: 'Be ready by',
                      minutesPerDay: 'Minutes a day',
                      minutesPerQuestion: 'Average minutes per question',
                      questions: 'How many questions to learn',
                    } as Record<string, string>
                  )[
                    field.field.split('.').findLast((part) => !/^\d+$/.test(part)) ?? field.field
                  ] ?? 'Check the highlighted fields.',
                ),
              })}
            </small>
          ))}
        {error instanceof ApiError && error.code === 'PROFILE' && (
          <p>
            <Link href="/resume/profile">{t('Open profile')}</Link>
          </p>
        )}
        {error instanceof ApiError && error.requestId && (
          <small>{t('Request: {id}', { id: error.requestId })}</small>
        )}
      </div>
    </div>
  ) : null;
}
export function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
/** Lets a form inside a dialog offer a way out next to its main button. */
const CloseDialog = createContext<(() => void) | null>(null);
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // Without a field to start with, the focus stays on the window and not on its close button.
    (
      dialog.querySelector<HTMLElement>(
        '.modal-body :is(input:not([type="checkbox"]), select, textarea)',
      ) ?? dialog
    ).focus();
  }, []);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={wide ? 'modal wide' : 'modal'}
      aria-labelledby={id}
    >
      <div className="modal-title">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t('Close dialog')}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <div className="modal-body">
        <CloseDialog value={onClose}>{children}</CloseDialog>
      </div>
    </dialog>
  );
}
/** The buttons of a form. In a dialog they stay in sight while the fields scroll. */
export function FormActions({
  error = null,
  cancel,
  children,
}: {
  error?: Error | null;
  /** Text of the button that closes the dialog. */
  cancel?: string;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const close = useContext(CloseDialog);
  return (
    <div className="form-actions">
      <ErrorNotice error={error} />
      <div className="button-row">
        {children}
        {close && (
          <button type="button" className="button" onClick={close}>
            {cancel ?? t('Cancel')}
          </button>
        )}
      </div>
    </div>
  );
}
export function Form({
  children,
  onSubmit,
  submit = 'Save',
  onDone,
  protectEdits = false,
  disabled = false,
  cancel,
}: {
  children?: React.ReactNode;
  onSubmit: (data: FormData) => Promise<unknown>;
  submit?: string;
  onDone?: () => void;
  protectEdits?: boolean;
  disabled?: boolean;
  cancel?: string;
}) {
  const { t } = useLocale();
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(protectEdits && dirty);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  return (
    <form
      onChange={protectEdits ? () => setDirty(true) : undefined}
      onReset={protectEdits ? () => setDirty(false) : undefined}
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setError(null);
        try {
          await onSubmit(new FormData(form));
          form.reset();
          onDone?.();
        } catch (error) {
          setError(error instanceof Error ? error : new Error(t('Request failed.')));
        } finally {
          setPending(false);
        }
      }}
    >
      <fieldset disabled={pending || disabled}>
        {children}
        <FormActions error={error} cancel={cancel}>
          <button className="button primary" type="submit">
            {pending ? t('Saving…') : t(submit)}
          </button>
        </FormActions>
      </fieldset>
    </form>
  );
}
export function Field({ label: text, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{text}</label>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id?: string }>, { id })
        : children}
    </div>
  );
}
