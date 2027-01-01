'use client';
import { useState } from 'react';
import Link from 'next/link';
import { nextStatuses, statuses, type ApplicationRow, type Resume } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Badge, Dialog } from '../../components/ui';
import { useRefresh } from '../../components/actions';
import { useConfirmLeave } from '../../components/unsaved-changes';
import { StatusForm } from './status-form';

type Move = { row: ApplicationRow; status: string };
const dragType = 'application/x-jobhunt-card';
export function ApplicationBoard({ rows, resumes }: { rows: ApplicationRow[]; resumes: Resume[] }) {
  const { t, label, date, known } = useLocale();
  const [move, setMove] = useState<Move | null>(null);
  const [over, setOver] = useState('');
  const [message, setMessage] = useState('');
  const [limits, setLimits] = useState<Record<string, number>>({});
  const refresh = useRefresh();
  const confirmLeave = useConfirmLeave();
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
                    {nextStatuses(status, !!row.submittedAt).map((next) => (
                      <option key={next} value={next}>
                        {label(next)}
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
          onClose={async () => {
            if (await confirmLeave()) setMove(null);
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
          <StatusForm
            application={move.row}
            status={move.status}
            resumes={resumes}
            submit={t('Confirm move')}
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
          />
        </Dialog>
      )}
    </>
  );
}
