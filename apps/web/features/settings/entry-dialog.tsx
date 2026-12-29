'use client';
import { useState } from 'react';
import { api } from '../../lib/api';
import {
  languageNames,
  type Catalog,
  type CatalogEntry,
  type Technology,
} from '../../lib/preparation';
import type { Locale } from '../../lib/translations';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Dialog, Field, Form } from '../../components/ui';

/** Without `entry` a new one is added, for technologies to the direction with `directionId`. */
export type EditedEntry =
  | { kind: 'directions'; entry?: CatalogEntry }
  | { kind: 'technologies'; entry?: Technology; directionId?: string };

export function EntryDialog({
  entry: edited,
  catalog,
  onClose,
}: {
  entry: EditedEntry;
  catalog: Catalog;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const refresh = useRefresh();
  const { kind, entry } = edited;
  const technology = kind === 'technologies';
  const [shared, setShared] = useState(technology && (edited.entry?.shared ?? !edited.directionId));
  const [directionIds, setDirectionIds] = useState<string[]>(
    technology
      ? (edited.entry?.directionIds ?? (edited.directionId ? [edited.directionId] : []))
      : [],
  );
  const order: Locale[] = [
    locale,
    ...(Object.keys(languageNames) as Locale[]).filter((value) => value !== locale),
  ];
  const title = entry
    ? t('Edit: {name}', { name: entry.names[locale] })
    : technology
      ? t('Add technology')
      : t('Add direction');
  const placement = { shared, directionIds: shared ? [] : directionIds };
  return (
    <Dialog title={title} onClose={onClose}>
      <Form
        onSubmit={async (data) => {
          if (technology && !shared && !directionIds.length)
            throw new Error('Choose at least one direction or make it a shared topic.');
          const names = Object.fromEntries(order.map((value) => [value, data.get(value)]));
          await (entry
            ? api(
                `preparation/${kind}/${entry.id}`,
                { version: entry.version, names, ...(technology && { placement }) },
                'PATCH',
              )
            : api(`preparation/${kind}`, { names, ...(technology && placement) }));
        }}
        onDone={() => {
          onClose();
          void refresh();
        }}
      >
        {order.map((value, index) => (
          <Field key={value} label={t('Name: {language}', { language: languageNames[value] })}>
            <input
              name={value}
              required={!index}
              maxLength={100}
              defaultValue={entry?.names[value]}
            />
          </Field>
        ))}
        <p className="muted">{t('An empty name is replaced with the name in another language.')}</p>
        {technology && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={shared}
                onChange={(event) => setShared(event.target.checked)}
              />
              {t('Shared topic: offer it with every direction')}
            </label>
            {!shared && (
              <fieldset className="direction-choice">
                <legend>{t('Directions')}</legend>
                {catalog.directions.map((direction) => (
                  <label className="check" key={direction.id}>
                    <input
                      type="checkbox"
                      checked={directionIds.includes(direction.id)}
                      onChange={(event) =>
                        setDirectionIds(
                          event.target.checked
                            ? [...directionIds, direction.id]
                            : directionIds.filter((id) => id !== direction.id),
                        )
                      }
                    />
                    {direction.names[locale]}
                  </label>
                ))}
              </fieldset>
            )}
          </>
        )}
      </Form>
    </Dialog>
  );
}
