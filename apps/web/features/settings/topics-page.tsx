'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import type { Catalog, CatalogEntry, Technology } from '../../lib/preparation';
import { useAction } from '../../components/actions';
import { ask } from '../../components/confirm';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { ErrorNotice } from '../../components/ui';
import { EntryDialog, type EditedEntry } from './entry-dialog';
import './settings.css';

interface Actions {
  pending: boolean;
  edit: (entry: EditedEntry) => void;
  run: (action: () => Promise<unknown>) => void;
}
export function TopicsSettingsPage() {
  const { t, locale } = useLocale();
  const { error, run } = useAction();
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<EditedEntry | null>(null);
  const catalog = useQuery({
    queryKey: ['catalog'],
    queryFn: () => api<Catalog>('preparation/catalog'),
  });
  const actions: Actions = {
    pending,
    edit: setEditing,
    run: async (action) => {
      setPending(true);
      await run(action);
      setPending(false);
    },
  };
  const { directions = [], technologies = [] } = catalog.data ?? {};
  const shared = technologies.filter((technology) => technology.shared);
  return (
    <>
      <PageHeader
        title={t('Study topics')}
        subtitle={t('Directions and technologies that you can choose in Preparation.')}
      >
        <button className="button primary" onClick={() => setEditing({ kind: 'directions' })}>
          <Plus size={17} aria-hidden="true" />
          {t('Add direction')}
        </button>
      </PageHeader>
      <ErrorNotice error={error ?? catalog.error} />
      {catalog.isPending && <p role="status">{t('Loading topics…')}</p>}
      {directions.map((direction) => (
        <Group
          key={direction.id}
          title={direction.names[locale]}
          hidden={direction.hidden}
          directionId={direction.id}
          technologies={technologies.filter((item) => item.directionIds.includes(direction.id))}
          actions={actions}
        >
          <EntryActions
            kind="directions"
            entry={direction}
            group={directions}
            actions={actions}
            onEdit={() => actions.edit({ kind: 'directions', entry: direction })}
          />
        </Group>
      ))}
      {catalog.data && (
        <Group title={t('Shared topics')} technologies={shared} actions={actions}>
          <p className="muted">{t('Shared topics are offered with every direction.')}</p>
        </Group>
      )}
      {editing && catalog.data && (
        <EntryDialog entry={editing} catalog={catalog.data} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
function Group({
  title,
  hidden = false,
  directionId,
  technologies,
  actions,
  children,
}: {
  title: string;
  hidden?: boolean;
  directionId?: string;
  technologies: Technology[];
  actions: Actions;
  children: React.ReactNode;
}) {
  const { t, locale } = useLocale();
  return (
    <details className="panel topic-group">
      <summary>
        <h2>{title}</h2>
        <span className="muted">{t('Topics: {count}', { count: technologies.length })}</span>
        {hidden && <span className="badge">{t('Hidden')}</span>}
      </summary>
      {children}
      <ul>
        {technologies.map((technology) => (
          <li key={technology.id}>
            <span>
              {technology.names[locale]}{' '}
              {technology.hidden && <span className="badge">{t('Hidden')}</span>}
            </span>
            <EntryActions
              kind="technologies"
              entry={technology}
              group={technologies}
              actions={actions}
              onEdit={() => actions.edit({ kind: 'technologies', entry: technology })}
            />
          </li>
        ))}
      </ul>
      <button
        className="button"
        onClick={() => actions.edit({ kind: 'technologies', directionId })}
      >
        <Plus size={17} aria-hidden="true" />
        {directionId ? t('Add technology') : t('Add shared topic')}
      </button>
    </details>
  );
}
function EntryActions({
  kind,
  entry,
  group,
  actions: { pending, run },
  onEdit,
}: {
  kind: 'directions' | 'technologies';
  entry: CatalogEntry;
  group: CatalogEntry[];
  actions: Actions;
  onEdit: () => void;
}) {
  const { t, locale } = useLocale();
  const name = entry.names[locale];
  const index = group.findIndex((item) => item.id === entry.id);
  const move = (step: -1 | 1) =>
    run(() => {
      const ids = group.map((item) => item.id);
      [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
      return api(`preparation/${kind}/order`, { ids }, 'PUT');
    });
  return (
    <div className="entry-actions">
      <button
        className="icon-button"
        aria-label={t('Move up: {name}', { name })}
        disabled={pending || !index}
        onClick={() => move(-1)}
      >
        <ArrowUp size={17} aria-hidden="true" />
      </button>
      <button
        className="icon-button"
        aria-label={t('Move down: {name}', { name })}
        disabled={pending || index === group.length - 1}
        onClick={() => move(1)}
      >
        <ArrowDown size={17} aria-hidden="true" />
      </button>
      <button className="text-button" aria-label={t('Edit: {name}', { name })} onClick={onEdit}>
        {t('Edit')}
      </button>
      <button
        className="text-button"
        aria-label={t(entry.hidden ? 'Show: {name}' : 'Hide: {name}', { name })}
        disabled={pending}
        onClick={() =>
          run(() =>
            api(
              `preparation/${kind}/${entry.id}`,
              { version: entry.version, hidden: !entry.hidden },
              'PATCH',
            ),
          )
        }
      >
        {t(entry.hidden ? 'Show' : 'Hide')}
      </button>
      {!entry.system && (
        <button
          className="text-button"
          aria-label={t('Delete: {name}', { name })}
          disabled={pending}
          onClick={async () => {
            const text = t(
              kind === 'technologies'
                ? 'Delete "{name}"? It also disappears from your topics in What to study.'
                : 'Delete "{name}"?',
              { name },
            );
            if (await ask({ text, action: t('Delete'), danger: true }))
              run(() => api(`preparation/${kind}/${entry.id}`, {}, 'DELETE'));
          }}
        >
          {t('Delete')}
        </button>
      )}
    </div>
  );
}
