'use client';
import { fromZone, toZone } from '../../lib/zoned-time';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, iso, type Action, type Interview, type Application } from '../../lib/api';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { Dialog, ErrorNotice, Field, Form } from '../../components/ui';
import { useAction, useRefresh } from '../../components/actions';
import { useConfirmLeave } from '../../components/unsaved-changes';

const records = {
  companies: [
    'Delete company',
    'Delete only this company? Linked vacancies must be moved or deleted first.',
  ],
  vacancies: [
    'Delete vacancy',
    'Delete only this vacancy? Linked applications must be deleted first.',
  ],
  applications: [
    'Delete application',
    'Delete this application, its history, notes, actions, interviews and contacts? The vacancy and resume files will remain.',
  ],
};
export function DeleteRecord({
  kind,
  record,
}: {
  kind: keyof typeof records;
  record: { id: string; revision: number };
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { error, run } = useAction();
  const [button, message] = records[kind];
  return (
    <div>
      <button
        className="text-button danger"
        type="button"
        onClick={async () => {
          if (await ask({ text: t(message), action: t(button), danger: true }))
            void run(async () => {
              await api(kind + '/' + record.id + '/delete', {
                confirm: true,
                revision: record.revision,
              });
              if (kind === 'applications') router.replace('/applications');
            });
        }}
      >
        {t(button)}
      </button>
      <ErrorNotice error={error} />
    </div>
  );
}
type Activity =
  | { kind: 'note'; item: Application['notes'][number] }
  | { kind: 'action'; item: Action }
  | { kind: 'interview'; item: Interview };
const titles = {
  note: ['Edit note', 'Delete note', 'Delete this note? The activity history stays.'],
  action: [
    'Edit action',
    'Delete action',
    'Delete this action? Its history, including the original title, stays.',
  ],
  interview: [
    'Edit interview',
    'Delete interview',
    'Delete this interview? Its history, including past outcomes, stays.',
  ],
};
function localTime(value: string) {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function ActivityControls({
  application,
  entry,
}: {
  application: Application;
  entry: Activity;
}) {
  const { t } = useLocale();
  const { error, run } = useAction();
  const confirmLeave = useConfirmLeave();
  const refresh = useRefresh();
  const [editing, setEditing] = useState<{ entry: Activity; revision: number } | null>(null);
  const [edit, remove, message] = titles[entry.kind];
  const save = (body: unknown) =>
    api('applications/' + application.id + '/activity/' + entry.item.id, body, 'PATCH');
  return (
    <>
      <div className="button-row">
        <button
          type="button"
          className="text-button"
          onClick={() => setEditing({ entry, revision: application.revision })}
        >
          {t(edit)}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={async () => {
            if (await ask({ text: t(message), action: t(remove), danger: true }))
              void run(() =>
                save({
                  revision: application.revision,
                  kind: 'delete_' + entry.kind,
                  confirm: true,
                }),
              );
          }}
        >
          {t(remove)}
        </button>
      </div>
      <ErrorNotice error={error} />
      {editing && (
        <Dialog
          title={t(edit)}
          onClose={async () => {
            if (await confirmLeave()) setEditing(null);
          }}
        >
          <Form
            protectEdits
            onSubmit={(data) => {
              const fields = Object.fromEntries(data);
              const value = editing.entry;
              if (value.kind === 'action')
                fields.dueAt =
                  fields.dueAt === localTime(value.item.dueAt)
                    ? value.item.dueAt
                    : iso(data.get('dueAt'));
              if (value.kind === 'interview')
                fields.scheduledAt =
                  fields.timezone === value.item.timezone &&
                  fields.scheduledAt === toZone(value.item.scheduledAt, value.item.timezone)
                    ? value.item.scheduledAt
                    : fromZone(String(fields.scheduledAt), String(fields.timezone));
              return save({ ...fields, kind: value.kind, revision: editing.revision });
            }}
            onDone={() => {
              setEditing(null);
              void refresh();
            }}
          >
            <ActivityFields entry={editing.entry} />
          </Form>
        </Dialog>
      )}
    </>
  );
}
function ActivityFields({ entry }: { entry: Activity }) {
  const { t, label } = useLocale();
  if (entry.kind === 'note')
    return (
      <Field label={t('Note')}>
        <textarea name="content" required maxLength={10000} defaultValue={entry.item.content} />
      </Field>
    );
  if (entry.kind === 'action')
    return (
      <>
        <Field label={t('Action')}>
          <input name="title" required maxLength={300} defaultValue={entry.item.title} />
        </Field>
        <Field label={t('Due date')}>
          <input
            name="dueAt"
            type="datetime-local"
            required
            defaultValue={localTime(entry.item.dueAt)}
          />
        </Field>
      </>
    );
  return (
    <>
      <Field label={t('Interview type')}>
        <select name="type" defaultValue={entry.item.type}>
          {['recruiter', 'technical', 'final', 'other'].map((key) => (
            <option key={key} value={key}>
              {label(key)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('Scheduled date')}>
        <input
          name="scheduledAt"
          type="datetime-local"
          required
          defaultValue={toZone(entry.item.scheduledAt, entry.item.timezone)}
        />
      </Field>
      <Field label={t('Timezone')}>
        <input name="timezone" required maxLength={100} defaultValue={entry.item.timezone} />
      </Field>
      <Field label={t('Outcome')}>
        <textarea name="outcome" maxLength={2000} defaultValue={entry.item.outcome ?? ''} />
      </Field>
    </>
  );
}
