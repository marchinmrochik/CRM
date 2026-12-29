'use client';
import { topicGroups, type Catalog } from '../../lib/preparation';
import { useLocale } from '../../components/locale';

/** Technologies grouped by direction. Hidden ones appear when they have questions. */
export function TechnologySelect({
  catalog,
  empty,
  ...props
}: React.ComponentProps<'select'> & { catalog: Catalog; empty: string }) {
  const { t, locale } = useLocale();
  const used = new Set(
    catalog.technologies.filter((item) => item.questions).map((item) => item.id),
  );
  return (
    <select {...props}>
      <option value="">{empty}</option>
      {topicGroups(catalog, used).map(({ direction, technologies }) => (
        <optgroup
          key={direction?.id ?? 'shared'}
          label={direction ? direction.names[locale] : t('Shared topics')}
        >
          {technologies.map((technology) => (
            <option key={technology.id} value={technology.id}>
              {technology.names[locale]}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
