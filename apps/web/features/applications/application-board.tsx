'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api, iso, statuses, type ApplicationRow, type Resume } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Badge, Dialog, Field, Form } from '../../components/ui';
import { useRefresh } from '../../components/actions';
import { useConfirmLeave } from '../../components/unsaved-changes';

type Move = { row: ApplicationRow; status: string };
const dragType = 'application/x-jobhunt-card';
export function ApplicationBoard({ rows, resumes }: { rows: ApplicationRow[]; resumes: Resume[] }) {
  const { t, label, date, known } = useLocale();
  const [move, setMove] = useState<Move | null>(null);
  const [over, setOver] = useState('');
  const [message, setMessage] = useState('');
  const [limits, setLimits] = useState<Record<string, number>>({});
  const refresh = useRefresh();
  const ask = useConfirmLeave();
  const propose = (row: ApplicationRow, status: string) => {
    if (!status || row.status === status) return;
    setMessage('');
    setMove({ row, status });
  };
  return (
    <>
      <p className="muted">
        {t('Drag a card or choose its next status from the menu. Confirm to move it.')}
      </p>
      <div role="status" aria-live="polite">
        {message}
      </div>
      <div className="application-board">
        {statuses.map((status) => {
          const group = rows.filter((row) => row.status === status);
          const limit = limits[status] ?? 12;
          return (
            <section
              className={'board-column' + (over === status ? ' board-target' : '')}
              aria-label={label(status)}
              key={status}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes(dragType)) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setOver(status);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setOver('');
                const id = event.dataTransfer.getData(dragType);
                const row = rows.find((x) => x.id === id);
                if (row) propose(row, status);
              }}
            >
              <div className="section-title">
                <h2>
                  <Badge value={status} />
                </h2>
                <strong>{group.length}</strong>
              </div>
              {group.slice(0, limit).map((row) => (
                <article
                  className="board-card"
                  key={row.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(dragType, row.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setOver('')}
                >
                  <Link className="table-link" href={'/applications/' + row.id} draggable={false}>
                    <strong>{row.vacancy.company.name}</strong>
                    <span>{row.vacancy.title}</span>
                  </Link>
                  <small>
                    {known(row.vacancy.source)}
                    {row.submittedAt ? ' · ' + date(row.submittedAt) : ''}
                  </small>
                  {row.actions[0] && <p>{row.actions[0].title}</p>}
                  <select
                    aria-label={t('Move {title}', { title: row.vacancy.title })}
                    value=""
                    onChange={(e) => propose(row, e.target.value)}
                  >
                    <option value="">{t('Move to…')}</option>
                    {statuses
                      .filter((k) => k !== status)
                      .map((k) => (
                        <option key={k} value={k}>
                          {label(k)}
                        </option>
                      ))}
                  </select>
                </article>
              ))}
              {group.length > limit && (
                <button
                  className="button"
                  onClick={() => setLimits({ ...limits, [status]: limit + 20 })}
                >
                  {t('Show more applications')}
                </button>
              )}
            </section>
          );
        })}
      </div>
      {move && (
        <Dialog
          title={t('Update status')}
          onClose={() => {
            if (ask()) setMove(null);
          }}
        >
          <p>
            <strong>
              {move.row.vacancy.company.name} · {move.row.vacancy.title}
            </strong>
          </p>
          <p>
            {label(move.row.status)} → {label(move.status)}
          </p>
          <Form
            protectEdits
            submit={t('Confirm move')}
            onSubmit={async (data) => {
              const submission = !move.row.submittedAt && move.status === 'applied';
              const resume = data.get('resume');
              await api('applications/' + move.row.id + '/transition', {
                revision: move.row.revision,
                status: move.status,
                reopen: data.has('reopen'),
                ...(submission
                  ? {
                      submittedAt: iso(data.get('submittedAt')),
                      noResume: resume === 'none',
                      resumeId: resume === 'none' ? undefined : resume,
                    }
                  : {}),
              });
            }}
            onDone={() => {
              setMessage(
                t('{title} moved to {status}.', {
                  title: move.row.vacancy.title,
                  status: label(move.status),
                }),
              );
              setMove(null);
              void refresh();
            }}
          >
            {!move.row.submittedAt && move.status === 'applied' && (
              <>
                <Field label={t('Submission date (for Applied)')}>
                  <input
                    name="submittedAt"
                    type="datetime-local"
                    required
                    defaultValue={new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                      .toISOString()
                      .slice(0, 16)}
                  />
                </Field>
                <Field label={t('Resume actually sent')}>
                  <select name="resume" required defaultValue={move.row.resumeId ?? ''}>
                    <option value="">{t('Select a resume')}</option>
                    <option value="none">{t('No resume was used for this application')}</option>
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.version ? ' · v' + r.version.number : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            {['accepted', 'withdrawn', 'rejected', 'no_response'].includes(move.row.status) && (
              <label className="check">
                <input type="checkbox" name="reopen" required />
                {t('I confirm reopening this application')}
              </label>
            )}
          </Form>
        </Dialog>
      )}
    </>
  );
}
